import React from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { EmptyState } from './EmptyState';

/** Shown instead of an empty state when the data could not be read. */
export const LoadFailed: React.FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const { t } = useLanguage();
  return (
    <EmptyState
      variant="minimal"
      icon="cloud-offline-outline"
      title={t('common.loadFailed')}
      message={t('common.loadFailedHint')}
      actionLabel={t('common.retry')}
      onAction={onRetry}
    />
  );
};
