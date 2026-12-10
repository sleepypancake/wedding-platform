import { useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/empty-state';
import { NativeSelectField, SelectField, TextAreaField, TextField } from '@/components/fields';
import { FormDialog } from '@/components/dialogs';
import { Ornament } from '@/components/ornament';
import { PageHeader } from '@/components/page-header';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

// Витрина стиля «свадебная бумага» (план admin-design, этап 1). Подключается только в режиме
// разработки (routes.tsx, import.meta.env.DEV) и в сборку не попадает. Данные — выдуманные.

const COLORS: { name: string; variable: string; note: string }[] = [
  { name: 'Фон страницы', variable: '--background', note: 'бумага' },
  { name: 'Карточка', variable: '--card', note: 'листы' },
  { name: 'Текст', variable: '--foreground', note: 'тёплый графит' },
  { name: 'Подписи', variable: '--muted-foreground', note: 'даты, пояснения' },
  { name: 'Акцент', variable: '--primary', note: 'шалфей-олива' },
  { name: 'Подложка', variable: '--secondary', note: 'лён' },
  { name: 'Рамка поля', variable: '--input', note: 'границы полей' },
  { name: 'Линия', variable: '--border', note: 'разделители' },
  { name: 'Ошибка', variable: '--destructive', note: 'терракота' },
  { name: 'Золото', variable: '--ornament', note: 'только декор' },
];

const GUESTS = [
  { name: 'Анна Белова', note: 'можно +1', side: 'Невеста' },
  { name: 'Пётр Орлов', note: 'ребёнок', side: 'Жених' },
  { name: 'Աննա Հովհաննիսյան', note: '—', side: 'Невеста' },
];

export function StylePage() {
  const [dialog, setDialog] = useState(false);

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-3xl flex-col gap-10 px-4 pt-6 pb-16 sm:px-6">
      <PageHeader
        title="Витрина стиля"
        description="Свадебная бумага: как выглядят элементы админки. Страница есть только в режиме разработки."
        actions={<Button onClick={() => setDialog(true)}>Открыть диалог</Button>}
      />

      <Section title="Цвета">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {COLORS.map((color) => (
            <li key={color.variable} className="flex flex-col gap-1.5">
              <span
                className="h-14 rounded-lg ring-1 ring-border/50"
                style={{ background: `var(${color.variable})` }}
              />
              <span className="text-sm font-semibold">{color.name}</span>
              <span className="text-xs text-muted-foreground">{color.note}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Шрифты">
        <Card>
          <CardContent className="flex flex-col gap-3">
            <p className="font-heading text-[2.5rem] leading-tight font-semibold">Анна и Пётр</p>
            <p className="font-heading text-[2rem] leading-tight font-semibold">
              Заголовок страницы — Cormorant Garamond
            </p>
            <p className="font-heading text-xl font-semibold">Заголовок карточки</p>
            <p>
              Основной текст, поля и таблицы — Manrope. Хорошо читается мелко и на телефоне: 12 июня
              2027 г. в 16:00.
            </p>
            <p className="text-sm text-muted-foreground">
              Подпись и пояснение — второстепенный цвет.
            </p>
            <p lang="hy">Հարսանիքի հրավեր — армянский текст, Noto Sans Armenian</p>
            <p lang="hy" className="font-heading text-2xl font-semibold">
              Աննա և Պետրոս
            </p>
          </CardContent>
        </Card>
      </Section>

      <Section title="Кнопки">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Сохранить</Button>
          <Button variant="outline">Отмена</Button>
          <Button variant="secondary">Вторичная</Button>
          <Button variant="ghost">Тихая</Button>
          <Button variant="destructive">Удалить</Button>
          <Button variant="link">Ссылка</Button>
          <Button disabled>Недоступна</Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="lg">Войти</Button>
          <Button size="sm" variant="outline">
            Изменить
          </Button>
          <Button size="sm" variant="destructive">
            Удалить
          </Button>
        </div>
      </Section>

      <Section title="Поля">
        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField label="Имя" defaultValue="Анна" />
            <TextField label="Фамилия" placeholder="Белова" hint="Как в приглашении" />
            <TextField label="Email" defaultValue="anna@" error="Укажите email" />
            <TextField label="Поиск по имени" type="search" />
            <SelectField
              label="Сторона"
              name="side"
              defaultValue="bride"
              items={[
                { value: 'bride', label: 'Невеста' },
                { value: 'groom', label: 'Жених' },
              ]}
            />
            <NativeSelectField label="Часовой пояс" defaultValue="Asia/Yerevan">
              <option value="Asia/Yerevan">Asia/Yerevan</option>
              <option value="Europe/Moscow">Europe/Moscow</option>
            </NativeSelectField>
            <div className="sm:col-span-2">
              <TextAreaField label="Заметки" defaultValue="Аллергия на орехи" />
            </div>
          </CardContent>
        </Card>
      </Section>

      <Section title="Карточки и бейджи">
        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Орловы</CardTitle>
              <CardDescription>+7 000 000-00-00 · orlovy@example.test</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <StatusBadge tone="success">Придут</StatusBadge>
              <StatusBadge>Черновик</StatusBadge>
              <StatusBadge tone="muted">В архиве</StatusBadge>
              <StatusBadge tone="danger">Не придут</StatusBadge>
              <StatusBadge tone="festive">Активна</StatusBadge>
            </CardContent>
          </Card>
          <div className="relative flex flex-col items-start gap-3 rounded-xl bg-card p-5 shadow-card ring-1 ring-border/50">
            <span className="font-heading text-2xl leading-tight font-semibold">Анна и Пётр</span>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>Пара</span>
              <StatusBadge tone="muted">В архиве</StatusBadge>
            </div>
          </div>
        </div>
      </Section>

      <Section title="Таблица">
        <Card>
          <CardContent>
            <Table aria-label="Пример таблицы гостей">
              <TableHeader>
                <TableRow>
                  <TableHead>Гость</TableHead>
                  <TableHead>Пометка</TableHead>
                  <TableHead>Сторона</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {GUESTS.map((guest) => (
                  <TableRow key={guest.name}>
                    <TableCell>{guest.name}</TableCell>
                    <TableCell className="text-muted-foreground">{guest.note}</TableCell>
                    <TableCell>{guest.side}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </Section>

      <Section title="Пустое состояние">
        <EmptyState
          title="Гостей пока нет"
          hint="Добавьте первого гостя или загрузите список из таблицы."
          action={<Button>Добавить гостя</Button>}
        />
      </Section>

      <Section title="Орнамент">
        <div className="flex flex-wrap items-center gap-6">
          <Ornament />
          <Ornament className="w-56" />
        </div>
      </Section>

      {dialog && (
        <FormDialog
          title="Новый гость"
          description="Пример диалога: поля и кнопки как в настоящих формах."
          submitLabel="Добавить"
          pending={false}
          onClose={() => setDialog(false)}
          onSubmit={() => setDialog(false)}
        >
          <TextField label="Имя" name="firstName" />
          <TextField label="Фамилия" name="lastName" />
        </FormDialog>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-heading text-2xl font-semibold">{title}</h2>
      {children}
    </section>
  );
}
