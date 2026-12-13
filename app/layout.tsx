import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '빙고데이 · 오늘의 루틴 빙고',
  description: '매일 새로운 빙고판으로 나만의 루틴을 채워보세요.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko"><body>{children}</body></html>;
}
