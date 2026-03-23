import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AIModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { CoursesModule } from './courses/courses.module';
import { TestsModule } from './tests/tests.module';
import { ChatModule } from './chat/chat.module';
import { EmbedModule } from './embed/embed.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AdminModule } from './admin/admin.module';
import { UploadsModule } from './uploads/uploads.module';
import { AssignmentsModule } from './assignments/assignments.module';
import { GroupsModule } from './groups/groups.module';
import { SearchModule } from './search/search.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ServeStaticModule.forRoot({
      rootPath: join(__dirname, '..', '..', 'lms-diplom-front', 'dist'),
      exclude: ['/uploads*'],
    }),
    PrismaModule,
    AIModule,
    AuthModule,
    UsersModule,
    CoursesModule,
    TestsModule,
    ChatModule,
    EmbedModule,
    NotificationsModule,
    AnalyticsModule,
    AdminModule,
    UploadsModule,
    AssignmentsModule,
    GroupsModule,
    SearchModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
