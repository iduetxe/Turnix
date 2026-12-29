import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { HomePage } from './HomePage';

export function App() {
  const { t } = useTranslation();

  useEffect(() => {
    document.title = t('app.title');
  }, [t]);

  return <HomePage />;
}
