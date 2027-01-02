(function () {
  var bill = document.querySelector('.bill');
  var inputs = [].slice.call(bill.querySelectorAll('input'));
  var buttons = bill.querySelectorAll('.step button');
  var count = bill.querySelector('.step output');
  var share = bill.querySelector('.amount');
  var people = 3;
  var money = function (cents) {
    return (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };
  // "1,500" and "1500.5" both work; anything else counts as nothing.
  var cents = function (input) {
    var n = Number(input.value.replace(/[,\s$]/g, ''));
    return n > 0 && n < 1e6 ? Math.round(n * 100) : 0;
  };
  var update = function () {
    var total = inputs.reduce(function (sum, input) { return sum + cents(input); }, 0);
    share.textContent = '$' + money(Math.round(total / people));
    count.textContent = people;
    buttons[0].disabled = people <= 2;
    buttons[1].disabled = people >= 12;
  };
  inputs.forEach(function (input) {
    input.addEventListener('input', update);
    input.addEventListener('blur', function () { input.value = money(cents(input)); update(); });
  });
  buttons[0].addEventListener('click', function () { people--; update(); });
  buttons[1].addEventListener('click', function () { people++; update(); });
  update();

  // The stamp lands once, when the last slip comes into view.
  var slip = document.querySelector('.slip');
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    slip.classList.add('wait');
    new IntersectionObserver(function (entries, observer) {
      if (!entries[0].isIntersecting) return;
      observer.disconnect();
      slip.classList.remove('wait');
      slip.classList.add('land');
    }, { threshold: 0.6 }).observe(slip);
  }
})();
