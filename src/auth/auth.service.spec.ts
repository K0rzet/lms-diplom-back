import { UnauthorizedException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { createMockPrisma, PrismaMock } from '../test-utils/mock-prisma';

describe('AuthService', () => {
  let prisma: PrismaMock;
  let jwtService: { sign: jest.Mock };
  let service: AuthService;

  const user = {
    id: 'user-1',
    email: 'student@example.com',
    password: '$2a$10$hash',
    firstName: 'Иван',
    lastName: 'Петров',
    role: UserRole.STUDENT,
  };

  beforeEach(() => {
    prisma = createMockPrisma();
    jwtService = { sign: jest.fn().mockReturnValue('signed.jwt') };
    service = new AuthService(prisma as any, jwtService as any);
  });

  it('registers a new user with a hashed password and returns a JWT payload', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue(user);

    const result = await service.register({
      email: user.email,
      password: 'secret123',
      firstName: user.firstName,
      lastName: user.lastName,
      role: UserRole.STUDENT,
      personalDataConsent: true,
      personalDataConsentVersion: 'pd-consent-2026-05-30',
      privacyPolicyVersion: '2026-05-30',
    });

    expect(prisma.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: UserRole.STUDENT,
        password: expect.not.stringMatching(/^secret123$/),
        personalDataConsentAt: expect.any(Date),
        personalDataConsentVersion: 'pd-consent-2026-05-30',
        privacyPolicyAcceptedAt: expect.any(Date),
        privacyPolicyVersion: '2026-05-30',
      }),
    });
    expect(jwtService.sign).toHaveBeenCalledWith({ sub: user.id, email: user.email, role: user.role });
    expect(result).toEqual({
      access_token: 'signed.jwt',
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
      },
    });
  });

  it('rejects duplicate registration emails', async () => {
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(service.register({
      email: user.email,
      password: 'secret123',
      firstName: user.firstName,
      lastName: user.lastName,
      role: UserRole.STUDENT,
      personalDataConsent: true,
      personalDataConsentVersion: 'pd-consent-2026-05-30',
      privacyPolicyVersion: '2026-05-30',
    })).rejects.toThrow(UnauthorizedException);
  });

  it('logs in a user only when the password matches', async () => {
    const hashedPassword = await bcrypt.hash('secret123', 4);
    prisma.user.findUnique.mockResolvedValue({ ...user, password: hashedPassword });

    const result = await service.login({ email: user.email, password: 'secret123' });

    expect(result.access_token).toBe('signed.jwt');
    expect(result.user).not.toHaveProperty('password');
  });

  it('rejects invalid login credentials', async () => {
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(service.login({ email: user.email, password: 'wrong-password' }))
      .rejects.toThrow(UnauthorizedException);
  });

  it('validates existing users and hides sensitive fields', async () => {
    prisma.user.findUnique.mockResolvedValue(user);

    await expect(service.validateUser(user.id)).resolves.toEqual({
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
    });
  });
});
