import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  createQuestionRequestSchema,
  questionSchema,
  reorderQuestionsRequestSchema,
  updateQuestionRequestSchema,
  type CreateQuestionRequest,
  type Question,
  type ReorderQuestionsRequest,
  type UpdateQuestionRequest,
} from '@wedding/contracts';
import { z } from 'zod';
import { IdPipe } from '../../shared/id.pipe.js';
import { RequirePermission } from '../access/require-permission.decorator.js';
import { QuestionsService } from './questions.service.js';

@ApiTags('questions')
@ApiUnauthorizedResponse({ description: 'Нет действующей сессии' })
@ApiForbiddenResponse({ description: 'Нет права или запрос с чужого источника' })
@ApiNotFoundResponse({ description: 'Свадьбы или вопроса нет' })
@RequirePermission('settings.edit')
@Controller('weddings/:weddingId/questions')
export class QuestionsController {
  constructor(@Inject(QuestionsService) private readonly questions: QuestionsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'listQuestions', summary: 'Вопросы анкеты по порядку' })
  @ApiOkResponse({ description: 'Вопросы', standardSchema: z.array(questionSchema) })
  list(@Param('weddingId') weddingId: string): Promise<Question[]> {
    return this.questions.list(weddingId);
  }

  @Post()
  @ApiOperation({ operationId: 'createQuestion', summary: 'Добавить вопрос' })
  @ApiCreatedResponse({ description: 'Вопрос добавлен', standardSchema: questionSchema })
  @ApiBadRequestResponse({ description: 'Нет текста на основном языке или нужных вариантов' })
  @ApiConflictResponse({ description: 'Достигнут предел списка' })
  create(
    @Param('weddingId') weddingId: string,
    @Body({ schema: createQuestionRequestSchema }) body: CreateQuestionRequest,
  ): Promise<Question> {
    return this.questions.create(weddingId, body);
  }

  @Post('reorder')
  @HttpCode(200)
  @ApiOperation({ operationId: 'reorderQuestions', summary: 'Задать порядок вопросов' })
  @ApiOkResponse({
    description: 'Вопросы в новом порядке',
    standardSchema: z.array(questionSchema),
  })
  @ApiBadRequestResponse({ description: 'В порядке не все вопросы свадьбы' })
  reorder(
    @Param('weddingId') weddingId: string,
    @Body({ schema: reorderQuestionsRequestSchema }) body: ReorderQuestionsRequest,
  ): Promise<Question[]> {
    return this.questions.reorder(weddingId, body);
  }

  @Patch(':questionId')
  @ApiOperation({
    operationId: 'updateQuestion',
    summary: 'Изменить, выключить или включить вопрос',
  })
  @ApiOkResponse({ description: 'Изменено', standardSchema: questionSchema })
  @ApiBadRequestResponse({ description: 'Нет текста на основном языке или нужных вариантов' })
  @ApiConflictResponse({ description: 'Убранный вариант уже выбрали гости' })
  update(
    @Param('weddingId') weddingId: string,
    @Param('questionId', IdPipe) questionId: string,
    @Body({ schema: updateQuestionRequestSchema }) body: UpdateQuestionRequest,
  ): Promise<Question> {
    return this.questions.update(weddingId, questionId, body);
  }

  @Delete(':questionId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteQuestion', summary: 'Удалить вопрос без ответов' })
  @ApiNoContentResponse({ description: 'Удалено' })
  @ApiConflictResponse({ description: 'На вопрос есть ответы: его можно только выключить' })
  remove(
    @Param('weddingId') weddingId: string,
    @Param('questionId', IdPipe) questionId: string,
  ): Promise<void> {
    return this.questions.remove(weddingId, questionId);
  }
}
