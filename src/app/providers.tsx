'use client';

import { SettingsProvider } from '@/components/SettingsContext';
import { DateRangeProvider } from '@/components/DateRangeContext';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <DateRangeProvider>
      <SettingsProvider>
        {children}
      </SettingsProvider>
    </DateRangeProvider>
  );
}