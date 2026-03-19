import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { UserRole } from '@prisma/client';

interface RequestUser {
  userId: string;
  role: UserRole;
}

@Injectable()
export class GroupsService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateGroupDto, user: RequestUser) {
    return this.prisma.group.create({
      data: {
        name: dto.name,
        description: dto.description,
        creatorId: user.userId,
      },
      include: {
        _count: { select: { members: true } },
      },
    });
  }

  async findAll(user: RequestUser) {
    if (user.role === UserRole.STUDENT) {
      return this.prisma.group.findMany({
        where: { members: { some: { userId: user.userId } } },
        include: {
          creator: { select: { id: true, firstName: true, lastName: true } },
          _count: { select: { members: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    return this.prisma.group.findMany({
      where: user.role === UserRole.ADMIN ? {} : { creatorId: user.userId },
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { members: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, user: RequestUser) {
    const group = await this.prisma.group.findUnique({
      where: { id },
      include: {
        creator: { select: { id: true, firstName: true, lastName: true } },
        members: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
          },
          orderBy: { addedAt: 'desc' },
        },
      },
    });
    if (!group) throw new NotFoundException('Группа не найдена');
    return group;
  }

  async update(id: string, dto: UpdateGroupDto, user: RequestUser) {
    const group = await this.prisma.group.findUnique({ where: { id } });
    if (!group) throw new NotFoundException('Группа не найдена');
    if (group.creatorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Нет прав для редактирования группы');
    }
    return this.prisma.group.update({
      where: { id },
      data: dto,
      include: { _count: { select: { members: true } } },
    });
  }

  async remove(id: string, user: RequestUser) {
    const group = await this.prisma.group.findUnique({ where: { id } });
    if (!group) throw new NotFoundException('Группа не найдена');
    if (group.creatorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Нет прав для удаления группы');
    }
    return this.prisma.group.delete({ where: { id } });
  }

  async addMember(groupId: string, email: string, user: RequestUser) {
    const group = await this.prisma.group.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundException('Группа не найдена');
    if (group.creatorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Нет прав для управления участниками');
    }

    const targetUser = await this.prisma.user.findUnique({ where: { email } });
    if (!targetUser) throw new NotFoundException('Пользователь с таким email не найден');

    const existing = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId: targetUser.id } },
    });
    if (existing) throw new ForbiddenException('Пользователь уже в группе');

    return this.prisma.groupMember.create({
      data: { groupId, userId: targetUser.id },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
      },
    });
  }

  async removeMember(groupId: string, userId: string, user: RequestUser) {
    const group = await this.prisma.group.findUnique({ where: { id: groupId } });
    if (!group) throw new NotFoundException('Группа не найдена');
    if (group.creatorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException('Нет прав для управления участниками');
    }

    const member = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
    });
    if (!member) throw new NotFoundException('Участник не найден');

    return this.prisma.groupMember.delete({ where: { id: member.id } });
  }
}
