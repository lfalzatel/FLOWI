import type { Metadata, Viewport } from 'next';
import './globals.css';
import './ui-kit.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { FormFlow } from '@/components/FormFlow';
import { LanguageProvider } from '@/lib/i18n';


export const metadata: Metadata = {
  title: {
    default: 'FLOWI — Tu dinero, en flujo',
    template: '%s · FLOWI',
  },
  description: 'Organiza tus gastos dictando por voz 🎙️, controla tu presupuesto con la regla 50/30/20 🎯 y mira tus finanzas en tiempo real 📊.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'FLOWI',
  },
  formatDetection: { telephone: false },
  icons: {
    icon:  [{ url: '/icons/icon-192.png' }],
    apple: [{ url: '/icons/apple-touch-icon.png' }],
  },
  openGraph: {
    title: 'FLOWI — Gastos Personales',
    description: 'Registra tus gastos por voz 🎙️, controla tu presupuesto 50/30/20 🎯 y mira tus finanzas en tiempo real 📊.',
    url: 'https://flowi-9af82.web.app/',
    siteName: 'FLOWI',
    images: [
      {
        url: 'https://flowi-9af82.web.app/icons/icon-512.png',
        width: 512,
        height: 512,
        alt: 'FLOWI App Icon',
      },
    ],
    locale: 'es_CO',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor:          '#05202E', // fondo del tema Glass; al cargar, ThemeProvider pone el del tema elegido
  width:               'device-width',
  initialScale:        1,
  maximumScale:        1,
  userScalable:        false,
  viewportFit:         'cover',
};

import { DataProvider } from '@/components/DataProvider';
import { FriendsProvider } from '@/components/FriendsProvider';
import { ChatsProvider } from '@/components/ChatsProvider';
import { ChatTourDemo } from '@/components/chat/ChatTourDemo';
import { NavTracker } from '@/components/layout/NavTracker';
import { ThemedBackground } from '@/components/effects/ThemedBackground';
import { BootSplash } from '@/components/layout/BootSplash';
import { LangSync } from '@/components/layout/LangSync';
import { SharedLinksProvider } from '@/components/SharedLinksProvider';
import { HouseholdProvider } from '@/components/HouseholdProvider';
import { BizLinksProvider } from '@/components/BizLinksProvider';
import { InAppNotificationProvider } from '@/hooks/useInAppNotifications';
import { ReminderWatcher } from '@/components/reminders/ReminderWatcher';
import { SmartAlertWatcher } from '@/components/alerts/SmartAlertWatcher';
import { PlayRenewalWatcher } from '@/components/plans/PlayRenewalWatcher';
import { AppGestures } from '@/components/layout/AppGestures';
import { NotificationPrompter } from '@/components/notifications/NotificationPrompter';
import { UpdateWatcher } from '@/components/layout/UpdateWatcher';
import { LimitPrompter } from '@/components/plans/LimitPrompter';
import { HistoryLockModal } from '@/components/plans/HistoryLockModal';
import { PremiumCelebration } from '@/components/plans/PremiumCelebration';
import { FriendCelebration } from '@/components/friends/FriendCelebration';
import { RankAwardCelebration } from '@/components/ranking/RankAwardCelebration';
import { UsageTracker } from '@/components/layout/UsageTracker';
import { InAppToastStack } from '@/components/layout/InAppToastStack';
import { AppLock } from '@/components/security/AppLock';
import { PlayStoreDetector } from '@/components/layout/PlayStoreDetector';
import { MotionManager } from '@/components/layout/MotionManager';
import { OfflineBanner } from '@/components/layout/OfflineBanner';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {/* Pone el tema guardado antes de pintar, para que no se vea un instante el tema por defecto */}
        <script dangerouslySetInnerHTML={{ __html: "try{document.documentElement.setAttribute('data-theme',localStorage.getItem('flowi-theme')||'glassmorphism')}catch(e){}" }} />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body className="bg-deep text-text-primary antialiased">
        <LanguageProvider>
        <InAppNotificationProvider>
          <ThemeProvider>
            <ThemedBackground />
            <FormFlow />
            <DataProvider>
            <FriendsProvider>
            <ChatsProvider>
            <HouseholdProvider>
            <SharedLinksProvider>
            <BizLinksProvider>
              {children}
              <InAppToastStack />
              <ChatTourDemo />
              <NavTracker />
              <ReminderWatcher />
              <SmartAlertWatcher />
              <PlayRenewalWatcher />
              <AppGestures />
              <NotificationPrompter />
              <UpdateWatcher />
              <LimitPrompter />
              <HistoryLockModal />
              <PremiumCelebration />
              <FriendCelebration />
              <RankAwardCelebration />
              <UsageTracker />
              <AppLock />
              <BootSplash />
              <LangSync />
              <PlayStoreDetector />
              <MotionManager />
              <OfflineBanner />
            </BizLinksProvider>
            </SharedLinksProvider>
            </HouseholdProvider>
            </ChatsProvider>
            </FriendsProvider>
            </DataProvider>
          </ThemeProvider>
        </InAppNotificationProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
