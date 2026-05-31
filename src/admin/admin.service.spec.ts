import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AdminService } from './admin.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('AdminService', () => {
  let prisma: PrismaMock;
  let service: AdminService;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new AdminService(prisma as any);
  });

  it('paginates users with optional search filters', async () => {
    prisma.user.findMany.mockResolvedValue([{ id: 'u1' }]);
    prisma.user.count.mockResolvedValue(21);

    const result = await service.getUsers(2, 10, 'ivan');

    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 10,
      take: 10,
      where: {
        OR: [
          { email: { contains: 'ivan', mode: 'insensitive' } },
          { firstName: { contains: 'ivan', mode: 'insensitive' } },
          { lastName: { contains: 'ivan', mode: 'insensitive' } },
        ],
      },
    }));
    expect(result.pagination).toEqual({ page: 2, limit: 10, total: 21, totalPages: 3 });
  });

  it('prevents administrators from mutating themselves', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'admin-1', isActive: true });

    await expect(service.changeUserRole('admin-1', UserRole.STUDENT, 'admin-1')).rejects.toThrow(ForbiddenException);
    await expect(service.toggleUserActive('admin-1', 'admin-1')).rejects.toThrow(ForbiddenException);
    await expect(service.deleteUser('admin-1', 'admin-1')).rejects.toThrow(ForbiddenException);
  });

  it('throws when deleting a missing course', async () => {
    prisma.course.findUnique.mockResolvedValue(null);

    await expect(service.deleteCourse('missing')).rejects.toThrow(NotFoundException);
  });

  it('builds system statistics and role distribution', async () => {
    prisma.user.count
      .mockResolvedValueOnce(10)
      .mockResolvedValueOnce(8)
      .mockResolvedValueOnce(2);
    prisma.course.count.mockResolvedValue(4);
    prisma.enrollment.count
      .mockResolvedValueOnce(12)
      .mockResolvedValueOnce(3);
    prisma.test.count.mockResolvedValue(5);
    prisma.testAttempt.count.mockResolvedValue(20);
    prisma.chatMessage.count.mockResolvedValue(30);
    prisma.user.groupBy.mockResolvedValue([{ role: UserRole.STUDENT, _count: { role: 7 } }]);

    const stats = await service.getSystemStats();

    expect(stats.users).toEqual({ total: 10, active: 8, newThisWeek: 2 });
    expect(stats.roleDistribution).toEqual([{ role: UserRole.STUDENT, count: 7 }]);
  });
});
