import CoreLocation
import ExpoModulesCore
import MapKit

/// Apple Maps address suggestions. No location permission is needed or asked for.
public class AddressSearchModule: Module {
  private lazy var search = AddressSearcher()

  public func definition() -> ModuleDefinition {
    Name("AddressSearch")

    AsyncFunction("suggest") { (query: String, promise: Promise) in
      self.search.suggest(query, promise: promise)
    }.runOnQueue(.main)

    AsyncFunction("resolve") { (id: String, promise: Promise) in
      self.search.resolve(id, promise: promise)
    }.runOnQueue(.main)
  }
}

/// Used on the main queue only: MKLocalSearchCompleter reports back there.
private final class AddressSearcher: NSObject, MKLocalSearchCompleterDelegate {
  private let completer = MKLocalSearchCompleter()
  private var pending: Promise?
  private var generation = 0
  private var completions: [String: MKLocalSearchCompletion] = [:]
  private var searchNumber = 0
  private var areaReady = false
  private var waitingForArea: [() -> Void] = []
  private let geocoder = CLGeocoder()

  override init() {
    super.init()
    completer.resultTypes = .address
    completer.delegate = self
  }

  func suggest(_ query: String, promise: Promise) {
    // The completer answers only its newest query, so an older one is let go here.
    pending?.reject("ERR_SUPERSEDED", "A newer search replaced this one")
    pending = promise
    searchNumber += 1
    let number = searchNumber
    if completer.queryFragment == query && !completer.isSearching {
      finish(completer.results)
      return
    }
    findArea { [weak self] in
      // Replaced by a newer search while the area was looked up.
      guard let self, self.searchNumber == number else { return }
      self.completer.queryFragment = query
    }
  }

  /// Without an area, Apple ranks matches from the whole world alike. The time zone's city is a
  /// rough one that needs no permission: "America/Los_Angeles" puts the US west coast first.
  /// Someone whose clock and region disagree gets the region they set, as their currency does.
  private func findArea(_ done: @escaping () -> Void) {
    if areaReady { return done() }
    waitingForArea.append(done)
    if waitingForArea.count > 1 { return }
    let zone = TimeZone.current
    let country = Locale.current.regionCode
    let city = (zone.identifier.split(separator: "/").last ?? "").replacingOccurrences(of: "_", with: " ")
    let finish: () -> Void = { [weak self] in
      guard let self, !self.areaReady else { return }
      self.areaReady = true
      let waiting = self.waitingForArea
      self.waitingForArea = []
      waiting.forEach { $0() }
    }
    // Never hold the first search up for long.
    DispatchQueue.main.asyncAfter(deadline: .now() + 2, execute: finish)
    geocoder.geocodeAddressString(city) { [weak self] placemarks, _ in
      guard let self else { return }
      // City names repeat; the right one shares the phone's clock.
      let match = placemarks?.first { $0.timeZone?.secondsFromGMT() == zone.secondsFromGMT() }
      if let match, country == nil || match.isoCountryCode == country {
        self.setArea(match, latitudeDelta: 10, longitudeDelta: 10)
        return finish()
      }
      guard let country, let name = Locale(identifier: "en_US").localizedString(forRegionCode: country) else {
        return finish()
      }
      self.geocoder.geocodeAddressString(name) { [weak self] placemarks, _ in
        if let match = placemarks?.first(where: { $0.isoCountryCode == country }) {
          self?.setArea(match, latitudeDelta: 25, longitudeDelta: 50)
        }
        finish()
      }
    }
  }

  private func setArea(_ place: CLPlacemark, latitudeDelta: Double, longitudeDelta: Double) {
    guard let center = place.location?.coordinate else { return }
    completer.region = MKCoordinateRegion(
      center: center,
      span: MKCoordinateSpan(latitudeDelta: latitudeDelta, longitudeDelta: longitudeDelta)
    )
  }

  func completerDidUpdateResults(_ completer: MKLocalSearchCompleter) {
    // Still working: these may belong to the previous letters.
    if completer.isSearching { return }
    finish(completer.results)
  }

  func completer(_ completer: MKLocalSearchCompleter, didFailWithError error: Error) {
    pending?.reject("ERR_ADDRESS_SEARCH", error.localizedDescription)
    pending = nil
  }

  private func finish(_ results: [MKLocalSearchCompletion]) {
    guard let promise = pending else { return }
    pending = nil
    generation += 1
    completions.removeAll()
    var rows: [[String: String]] = []
    for (index, result) in results.enumerated() {
      let id = "\(generation):\(index)"
      completions[id] = result
      rows.append(["id": id, "title": result.title, "subtitle": result.subtitle])
    }
    promise.resolve(rows)
  }

  func resolve(_ id: String, promise: Promise) {
    guard let completion = completions[id] else {
      promise.reject("ERR_ADDRESS_GONE", "That suggestion is no longer available")
      return
    }
    MKLocalSearch(request: MKLocalSearch.Request(completion: completion)).start { response, error in
      guard let placemark = response?.mapItems.first?.placemark else {
        promise.reject("ERR_ADDRESS_RESOLVE", error?.localizedDescription ?? "Address not found")
        return
      }
      promise.resolve([
        "lat": placemark.coordinate.latitude,
        "lng": placemark.coordinate.longitude,
        "label": placemark.title ?? "",
      ] as [String: Any])
    }
  }
}
