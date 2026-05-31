import { NotificationType } from '@prisma/client';
import { NotificationsService } from './notifications.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('NotificationsService', () => {
  let prisma: PrismaMock;
  let service: NotificationsService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new NotificationsService(prisma as any);
  });

  it('serializes notification payloads when creating notifications', async () => {
    prisma.notification.create.mockResolvedValue({ id: 'n1' });

    await service.create('u1', NotificationType.ENROLLMENT, 'Запись', 'Готово', { courseId: 'c1' });

    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: {
        userId: 'u1',
        type: NotificationType.ENROLLMENT,
        title: 'Запись',
        message: 'Готово',
        data: JSON.stringify({ courseId: 'c1' }),
      },
    });
  });

  it('reads unread counts and marks notifications as read by owner', async () => {
    prisma.notification.count.mockResolvedValue(3);
    prisma.notification.updateMany.mockResolvedValue({ count: 1 });

    await expect(service.getUnreadCount('u1')).resolves.toBe(3);
    await service.markAsRead('n1', 'u1');
    await service.markAllAsRead('u1');

    expect(prisma.notification.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 'n1', userId: 'u1' },
      data: { isRead: true },
    });
    expect(prisma.notification.updateMany).toHaveBeenNthCalledWith(2, {
      where: { userId: 'u1', isRead: false },
      data: { isRead: true },
    });
  });

  it('creates bulk notifications for new lessons', async () => {
    prisma.notification.createMany.mockResolvedValue({ count: 2 });

    await service.notifyNewLesson(['u1', 'u2'], 'React', 'Hooks', 'lesson-1');

    expect(prisma.notification.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ userId: 'u1', type: NotificationType.NEW_LESSON }),
        expect.objectContaining({ userId: 'u2', data: JSON.stringify({ lessonId: 'lesson-1' }) }),
      ],
    });
  });
});
