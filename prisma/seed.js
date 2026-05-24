const { PrismaClient, UserRole } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const users = [
  {
    email: 'admin@focusuma.local',
    password: 'Admin123!',
    firstName: 'System',
    lastName: 'Admin',
    role: UserRole.ADMIN,
  },
  {
    email: 'teacher@focusuma.local',
    password: 'Teacher123!',
    firstName: 'Main',
    lastName: 'Teacher',
    role: UserRole.TEACHER,
  },
  {
    email: 'student@focusuma.local',
    password: 'Student123!',
    firstName: 'Demo',
    lastName: 'Student',
    role: UserRole.STUDENT,
  },
];

async function main() {
  for (const user of users) {
    const hashedPassword = await bcrypt.hash(user.password, 10);
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        password: hashedPassword,
        isActive: true,
      },
      create: {
        email: user.email,
        password: hashedPassword,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        isActive: true,
      },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
