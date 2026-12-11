import { Inject, Injectable } from '@nestjs/common';
import type { GuestQuestion, ResponsesOverview } from '@wedding/contracts';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { readOptions } from '../rsvp/question-config.js';
import { householdSelect, toHousehold } from './household-response.js';

@Injectable()
export class ResponsesService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // Сводка и ответы по семьям. Считаются действующие приглашения: отозванные не в счёте.
  async overview(weddingId: string): Promise<ResponsesOverview> {
    const [rows, questions] = await Promise.all([
      this.prisma.invitation.findMany({
        where: { weddingId, status: { not: 'REVOKED' } },
        select: householdSelect,
      }),
      this.prisma.rSVPQuestion.findMany({
        where: { weddingId },
        select: {
          id: true,
          type: true,
          scope: true,
          label: true,
          isRequired: true,
          isActive: true,
          config: true,
        },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
    ]);

    const households = rows
      .map(toHousehold)
      .sort((a, b) => a.householdName.localeCompare(b.householdName, 'ru'));
    const guests = households.flatMap((household) => household.guests);
    const accepted = guests.filter(({ attendance }) => attendance === 'ACCEPTED');

    return {
      summary: {
        invitedGuests: guests.length,
        acceptedGuests: accepted.length,
        declinedGuests: guests.filter(({ attendance }) => attendance === 'DECLINED').length,
        noResponseGuests: guests.filter(({ attendance }) => attendance === null).length,
        plusOnes: accepted.filter(({ plusOne }) => plusOne).length,
      },
      questions: questions.map(
        ({ config, label, ...question }): GuestQuestion & { isActive: boolean } => ({
          ...question,
          label: label as Record<string, string>,
          options: readOptions(config),
        }),
      ),
      households,
    };
  }
}
