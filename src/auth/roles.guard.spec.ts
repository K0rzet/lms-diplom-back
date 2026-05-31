import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const context = (role?: string) => ({
    getHandler: jest.fn(),
    getClass: jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({ user: role ? { role } : undefined }),
    }),
  });

  it('allows requests when no roles are required', () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(undefined) } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(context('STUDENT') as any)).toBe(true);
  });

  it('checks required roles against request user', () => {
    const reflector = { getAllAndOverride: jest.fn().mockReturnValue(['TEACHER', 'ADMIN']) } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(context('TEACHER') as any)).toBe(true);
    expect(guard.canActivate(context('STUDENT') as any)).toBe(false);
  });
});
