import { Controller, Get, Module, Query } from '@nestjs/common';
import { Roles } from '../auth/decorators';
import { UsersService } from './users.service';

/** Admin-only user directory (RBAC example). */
@Controller('v1/admin/users')
@Roles('admin')
export class AdminUsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  async list(@Query('limit') limit?: string) {
    const n = Math.min(Math.max(Number(limit) || 50, 1), 200);
    return { items: await this.users.list(n) };
  }
}

@Module({
  controllers: [AdminUsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
