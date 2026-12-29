import React from 'react';
import { Event } from '../api/eventsApi';
import { useLanguage } from '../context/LanguageContext';
import { toBcp47Locale } from '../utils/dateLocales';
import { ListRow, RowIcon } from './ui/ListRow';

interface EventCardProps {
  event: Event;
  onPress?: () => void;
  separator?: boolean;
}

export const EventCard: React.FC<EventCardProps> = ({ event, onPress, separator = true }) => {
  const { language } = useLanguage();
  const time = (date: string) => new Date(date).toLocaleTimeString(toBcp47Locale(language), {
    hour: 'numeric', minute: '2-digit',
  });

  return (
    <ListRow
      title={event.title}
      subtitle={event.description || undefined}
      leading={<RowIcon name="calendar-outline" />}
      value={`${time(event.date)}${event.endDate ? ` – ${time(event.endDate)}` : ''}`}
      onPress={onPress}
      separator={separator}
    />
  );
};
