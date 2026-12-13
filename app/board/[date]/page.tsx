import { BingoApp } from '@/components/bingo-app';

export default async function BoardPage({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  return <BingoApp initialDate={date} />;
}
