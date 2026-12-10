// Описание наполнения сайта (ADR-02 плана site-content): виды полей, разделы и схема дизайна.
// Из одной схемы выводятся проверка (validate.ts), тип наполнения (ниже) и форма админки.

export interface FieldBase {
  key: string;
  // подпись и подсказка для админки — по-русски
  label: string;
  hint?: string;
  required?: boolean;
}

// одна строка, без переносов
export interface TextField extends FieldBase {
  kind: 'text';
  max: number;
}

// абзацы
export interface MultilineField extends FieldBase {
  kind: 'multiline';
  max: number;
}

// «ЧЧ:ММ»
export interface TimeField extends FieldBase {
  kind: 'time';
}

// только https:
export interface UrlField extends FieldBase {
  kind: 'url';
}

export interface ChoiceOption {
  value: string;
  label: string;
  // картинка-превью на сайте этого дизайна, путь от адреса сайта: «/art/cake.webp»
  preview?: string;
}

// значение из списка; пусто — «без картинки»
export interface ChoiceField extends FieldBase {
  kind: 'choice';
  options: readonly ChoiceOption[];
}

// одно фото (ADR-07): в наполнении хранится только id файла
export interface ImageField extends FieldBase {
  kind: 'image';
}

// до max фото, с порядком
export interface ImagesField extends FieldBase {
  kind: 'images';
  max: number;
}

export type LeafField =
  TextField | MultilineField | TimeField | UrlField | ChoiceField | ImageField | ImagesField;

// повторяемый блок: от min до max элементов, у каждого — устойчивый id
export interface RepeatField extends FieldBase {
  kind: 'repeat';
  min: number;
  max: number;
  // слова для админки: «событие», «+ Добавить событие»
  itemLabel: string;
  addLabel: string;
  // поля краткого вида блока: «16:00 · Церемония»
  summary: readonly string[];
  fields: readonly LeafField[];
}

export type Field = LeafField | RepeatField;
export type FieldKind = Field['kind'];

export interface SectionSchema {
  key: string;
  label: string;
  hint?: string;
  fields: readonly Field[];
}

export interface SiteSchema {
  // frontendKey сайта
  key: string;
  label: string;
  // языки, на которых у дизайна есть подписи интерфейса
  locales: readonly string[];
  sections: readonly SectionSchema[];
}

// Поля, которые зависят от языка: их тексты лежат в переводах раздела
export const LOCALIZED_KINDS = ['text', 'multiline'] as const satisfies readonly FieldKind[];

export const isLocalized = (field: Field): field is TextField | MultilineField =>
  field.kind === 'text' || field.kind === 'multiline';

export const isRepeat = (field: Field): field is RepeatField => field.kind === 'repeat';

// ---------- тип наполнения, выведенный из схемы ----------

type LeafValue<F> = F extends { kind: 'choice'; options: readonly (infer O)[] }
  ? (O extends { value: infer V } ? V : never) | null
  : F extends { kind: 'image' }
    ? string | null
    : F extends { kind: 'images' }
      ? string[]
      : string;

type FieldValue<F> = F extends { kind: 'repeat'; fields: infer Fs extends readonly LeafField[] }
  ? ({ id: string } & FieldsValue<Fs>)[]
  : LeafValue<F>;

export type FieldsValue<Fs extends readonly Field[]> = {
  [F in Fs[number] as F['key']]: FieldValue<F>;
};

// Наполнение на одном языке, как его видит сайт: пустой текст — '', нет фото — null
export type SiteContentOf<S extends SiteSchema> = {
  [Sec in S['sections'][number] as Sec['key']]: FieldsValue<Sec['fields']>;
};
