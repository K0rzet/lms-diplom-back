import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { GroupsService } from './groups.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('GroupsService', () => {
  let prisma: PrismaMock;
  let service: GroupsService;

  const teacher = { userId: 'teacher-1', role: UserRole.TEACHER };
  const admin = { userId: 'admin-1', role: UserRole.ADMIN };
  const student = { userId: 'student-1', role: UserRole.STUDENT };

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new GroupsService(prisma as any);
  });

  it('creates groups for the current teacher', async () => {
    prisma.group.create.mockResolvedValue({ id: 'g1', name: '221-322' });

    await service.create({ name: '221-322', description: 'Группа' }, teacher);

    expect(prisma.group.create).toHaveBeenCalledWith({
      data: { name: '221-322', description: 'Группа', creatorId: teacher.userId },
      include: { _count: { select: { members: true } } },
    });
  });

  it('scopes group list by user role', async () => {
    prisma.group.findMany.mockResolvedValue([]);

    await service.findAll(student);
    await service.findAll(teacher);
    await service.findAll(admin);

    expect(prisma.group.findMany).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: { members: { some: { userId: student.userId } } },
    }));
    expect(prisma.group.findMany).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: { creatorId: teacher.userId },
    }));
    expect(prisma.group.findMany).toHaveBeenNthCalledWith(3, expect.objectContaining({ where: {} }));
  });

  it('allows only group owner or admin to update and remove members', async () => {
    prisma.group.findUnique.mockResolvedValue({ id: 'g1', creatorId: 'teacher-2' });

    await expect(service.update('g1', { name: 'Новая' }, teacher)).rejects.toThrow(ForbiddenException);
    await expect(service.remove('g1', teacher)).rejects.toThrow(ForbiddenException);
  });

  it('adds a new member by email and prevents duplicates', async () => {
    prisma.group.findUnique.mockResolvedValue({ id: 'g1', creatorId: teacher.userId });
    prisma.user.findUnique.mockResolvedValue({ id: 'student-2', email: 's@example.com' });
    prisma.groupMember.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'gm1' });
    prisma.groupMember.create.mockResolvedValue({ id: 'gm2' });

    await service.addMember('g1', 's@example.com', teacher);
    await expect(service.addMember('g1', 's@example.com', teacher)).rejects.toThrow(ForbiddenException);

    expect(prisma.groupMember.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { groupId: 'g1', userId: 'student-2' },
    }));
  });

  it('throws when a group or member is missing', async () => {
    prisma.group.findUnique.mockResolvedValue(null);

    await expect(service.findOne('missing', teacher)).rejects.toThrow(NotFoundException);
    await expect(service.addMember('missing', 'x@example.com', teacher)).rejects.toThrow(NotFoundException);
  });
});
