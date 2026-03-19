import {
  Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, Request,
} from '@nestjs/common';
import { GroupsService } from './groups.service';
import { CreateGroupDto } from './dto/create-group.dto';
import { UpdateGroupDto } from './dto/update-group.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';

@Controller('groups')
@UseGuards(JwtAuthGuard)
export class GroupsController {
  constructor(private readonly groupsService: GroupsService) {}

  @Post()
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  create(@Body() dto: CreateGroupDto, @Request() req) {
    return this.groupsService.create(dto, req.user);
  }

  @Get()
  findAll(@Request() req) {
    return this.groupsService.findAll(req.user);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req) {
    return this.groupsService.findOne(id, req.user);
  }

  @Patch(':id')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  update(@Param('id') id: string, @Body() dto: UpdateGroupDto, @Request() req) {
    return this.groupsService.update(id, dto, req.user);
  }

  @Delete(':id')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  remove(@Param('id') id: string, @Request() req) {
    return this.groupsService.remove(id, req.user);
  }

  @Post(':id/members')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  addMember(@Param('id') groupId: string, @Body() dto: AddMemberDto, @Request() req) {
    return this.groupsService.addMember(groupId, dto.email, req.user);
  }

  @Delete(':id/members/:userId')
  @UseGuards(RolesGuard)
  @Roles('TEACHER', 'ADMIN')
  removeMember(@Param('id') groupId: string, @Param('userId') userId: string, @Request() req) {
    return this.groupsService.removeMember(groupId, userId, req.user);
  }
}
