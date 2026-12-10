import type { ReactNode } from 'react';
import { Ornament } from '@/components/ornament';
import { Card, CardContent, CardHeader } from '@/components/ui/card';

// Вход и задание пароля: карточка по центру на «бумаге» с лёгкой акварелью (ADR-03 плана admin-design)
export function AuthScreen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="paper-wash flex min-h-svh flex-col items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader className="justify-items-center gap-2 text-center">
          <p className="text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase">
            Wedding Platform
          </p>
          <h1 className="font-heading text-[2rem] leading-tight font-semibold">{title}</h1>
          <Ornament />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">{children}</CardContent>
      </Card>
    </main>
  );
}
