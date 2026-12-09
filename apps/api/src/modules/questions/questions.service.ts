import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DEFAULT_LANGUAGES,
  isChoiceType,
  QUESTIONS_PER_WEDDING_LIMIT,
  type CreateQuestionRequest,
  type Question,
  type QuestionOption,
  type QuestionOptionInput,
  type QuestionType,
  type ReorderQuestionsRequest,
  type UpdateQuestionRequest,
} from '@wedding/contracts';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { lockWedding } from '../../shared/locks.js';
import { optionsConfig, readOptions } from '../rsvp/question-config.js';

const select = {
  id: true,
  type: true,
  scope: true,
  label: true,
  isRequired: true,
  isActive: true,
  sortOrder: true,
  config: true,
  _count: { select: { answers: true } },
} satisfies Prisma.RSVPQuestionSelect;

type Row = Prisma.RSVPQuestionGetPayload<{ select: typeof select }>;

const toQuestion = ({ config, label, _count, ...row }: Row): Question => ({
  ...row,
  label: label as Record<string, string>,
  options: readOptions(config),
  hasAnswers: _count.answers > 0,
});

const notFound = () => new NotFoundException('Вопроса нет в этой свадьбе');

const MIN_OPTIONS = 2;

@Injectable()
export class QuestionsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(weddingId: string): Promise<Question[]> {
    const rows = await this.prisma.rSVPQuestion.findMany({
      where: { weddingId },
      select,
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toQuestion);
  }

  create(weddingId: string, request: CreateQuestionRequest): Promise<Question> {
    return this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const main = await this.mainLanguage(tx, weddingId);
      this.requireMainLanguage(request.label, main);
      const options = this.buildOptions(request.type, request.options, main, []);

      const last = await tx.rSVPQuestion.aggregate({
        where: { weddingId },
        _count: true,
        _max: { sortOrder: true },
      });
      if (last._count >= QUESTIONS_PER_WEDDING_LIMIT) {
        throw new ConflictException(`Не больше ${QUESTIONS_PER_WEDDING_LIMIT} вопросов на свадьбу`);
      }

      const created = await tx.rSVPQuestion.create({
        data: {
          weddingId,
          // ключ нужен базе, пара его не видит
          key: `q-${randomUUID().slice(0, 8)}`,
          type: request.type,
          scope: request.scope,
          label: request.label,
          isRequired: request.isRequired ?? false,
          sortOrder: (last._max.sortOrder ?? 0) + 1,
          config: options ? optionsConfig(options) : {},
        },
        select,
      });
      return toQuestion(created);
    });
  }

  update(weddingId: string, id: string, request: UpdateQuestionRequest): Promise<Question> {
    return this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const current = await tx.rSVPQuestion.findFirst({ where: { id, weddingId }, select });
      if (!current) throw notFound();

      const main = await this.mainLanguage(tx, weddingId);
      if (request.label) this.requireMainLanguage(request.label, main);

      let config: Prisma.InputJsonValue | undefined;
      if (request.options !== undefined) {
        const existing = readOptions(current.config);
        const options = this.buildOptions(current.type, request.options, main, existing);
        await this.checkRemovedOptionsUnused(tx, id, existing, options ?? []);
        config = optionsConfig(options ?? []);
      }

      const updated = await tx.rSVPQuestion.update({
        where: { id },
        data: {
          label: request.label,
          isRequired: request.isRequired,
          isActive: request.isActive,
          config,
        },
        select,
      });
      return toQuestion(updated);
    });
  }

  // Вопрос с ответами только выключается: ответы и история не теряют смысл (ADR-04)
  async remove(weddingId: string, id: string): Promise<void> {
    // одним запросом: условие «ответов нет» проверяется самой базой при удалении
    const { count } = await this.prisma.rSVPQuestion.deleteMany({
      where: { id, weddingId, answers: { none: {} } },
    });
    if (count > 0) return;

    const exists = await this.prisma.rSVPQuestion.count({ where: { id, weddingId } });
    if (exists === 0) throw notFound();
    throw new ConflictException('На вопрос есть ответы: его можно только выключить');
  }

  reorder(weddingId: string, { questionIds }: ReorderQuestionsRequest): Promise<Question[]> {
    return this.prisma.$transaction(async (tx) => {
      await lockWedding(tx, weddingId);
      const existing = await tx.rSVPQuestion.findMany({
        where: { weddingId },
        select: { id: true },
      });
      const wanted = new Set(questionIds);
      if (
        wanted.size !== questionIds.length ||
        existing.length !== questionIds.length ||
        existing.some(({ id }) => !wanted.has(id))
      ) {
        throw new BadRequestException(
          'Порядок должен содержать все вопросы свадьбы по одному разу',
        );
      }

      for (const [index, id] of questionIds.entries()) {
        await tx.rSVPQuestion.update({ where: { id }, data: { sortOrder: index + 1 } });
      }

      const rows = await tx.rSVPQuestion.findMany({
        where: { weddingId },
        select,
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });
      return rows.map(toQuestion);
    });
  }

  private async mainLanguage(tx: Prisma.TransactionClient, weddingId: string): Promise<string> {
    const settings = await tx.weddingSettings.findUnique({
      where: { weddingId },
      select: { languages: true },
    });
    return settings?.languages[0] ?? DEFAULT_LANGUAGES[0];
  }

  // Текст на основном языке обязателен (ADR-04)
  private requireMainLanguage(text: Record<string, string>, main: string): void {
    if (!text[main]) {
      throw new BadRequestException(`Нужен текст на основном языке свадьбы (${main})`);
    }
  }

  // У вопросов с выбором — от двух вариантов, у остальных вариантов нет. Значение
  // нового варианта назначается здесь, у существующего — сохраняется.
  private buildOptions(
    type: QuestionType,
    input: QuestionOptionInput[] | undefined,
    main: string,
    existing: QuestionOption[],
  ): QuestionOption[] | null {
    if (!isChoiceType(type)) {
      if (input && input.length > 0) {
        throw new BadRequestException('Варианты бывают только у вопросов с выбором');
      }
      return null;
    }
    if (!input || input.length < MIN_OPTIONS) {
      throw new BadRequestException(`Нужно не меньше ${MIN_OPTIONS} вариантов ответа`);
    }

    const known = new Set(existing.map(({ value }) => value));
    const used = new Set<string>();
    return input.map(({ value, label }) => {
      this.requireMainLanguage(label, main);
      if (value !== undefined && !known.has(value)) {
        throw new BadRequestException('Неизвестный вариант ответа');
      }
      const chosen = value ?? this.newValue(used, known);
      if (used.has(chosen)) throw new BadRequestException('Вариант указан дважды');
      used.add(chosen);
      return { value: chosen, label };
    });
  }

  private newValue(used: Set<string>, known: Set<string>): string {
    let value: string;
    do {
      value = `o${randomUUID().slice(0, 6)}`;
    } while (used.has(value) || known.has(value));
    return value;
  }

  // Вариант, который уже выбрали гости, не убирается: ответ потерял бы смысл
  private async checkRemovedOptionsUnused(
    tx: Prisma.TransactionClient,
    questionId: string,
    before: QuestionOption[],
    after: QuestionOption[],
  ): Promise<void> {
    const kept = new Set(after.map(({ value }) => value));
    const removed = before.filter(({ value }) => !kept.has(value)).map(({ value }) => value);
    if (removed.length === 0) return;

    const answers = await tx.rSVPAnswer.findMany({
      where: { questionId },
      select: { value: true },
    });
    const chosen = new Set(
      answers.flatMap(({ value }) => (Array.isArray(value) ? value : [value])),
    );
    if (removed.some((value) => chosen.has(value))) {
      throw new ConflictException('Этот вариант уже выбрали гости: его можно только переименовать');
    }
  }
}
