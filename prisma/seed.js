const {
  PrismaClient,
  UserRole,
  CourseStatus,
  EnrollmentType,
  TestStatus,
  TestType,
  TestAccess,
  QuestionType,
  NotificationType,
} = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const now = new Date();

const users = [
  {
    id: 'demo-admin',
    email: 'admin@focusuma.local',
    password: 'Admin123!',
    firstName: 'System',
    lastName: 'Admin',
    role: UserRole.ADMIN,
    bio: 'Администратор демонстрационного стенда FocusUma.',
  },
  {
    id: 'demo-teacher-main',
    email: 'teacher@focusuma.local',
    password: 'Teacher123!',
    firstName: 'Main',
    lastName: 'Teacher',
    role: UserRole.TEACHER,
    bio: 'Преподаватель веб-разработки и баз данных.',
  },
  {
    id: 'demo-teacher-qa',
    email: 'qa.teacher@focusuma.local',
    password: 'Teacher123!',
    firstName: 'Анна',
    lastName: 'Соколова',
    role: UserRole.TEACHER,
    bio: 'Ведёт практические занятия по тестированию и качеству ПО.',
  },
  {
    id: 'demo-student-main',
    email: 'student@focusuma.local',
    password: 'Student123!',
    firstName: 'Demo',
    lastName: 'Student',
    role: UserRole.STUDENT,
    bio: 'Студент для демонстрации прохождения курсов.',
  },
  {
    id: 'demo-student-olga',
    email: 'olga.student@focusuma.local',
    password: 'Student123!',
    firstName: 'Ольга',
    lastName: 'Иванова',
    role: UserRole.STUDENT,
  },
  {
    id: 'demo-student-dmitry',
    email: 'dmitry.student@focusuma.local',
    password: 'Student123!',
    firstName: 'Дмитрий',
    lastName: 'Петров',
    role: UserRole.STUDENT,
  },
];

const demoCourseIds = [
  'demo-course-web',
  'demo-course-db',
  'demo-course-qa',
];

const standaloneTestIds = ['demo-test-entry'];

const demoAttemptIds = [
  'demo-attempt-student-web-final',
  'demo-attempt-olga-web-final',
  'demo-attempt-dmitry-web-final-active',
  'demo-attempt-student-db-sql',
  'demo-attempt-olga-entry',
];

const courses = [
  {
    id: 'demo-course-web',
    creatorId: 'demo-teacher-main',
    title: 'Современная веб-разработка',
    description:
      'Практический курс по архитектуре клиент-серверных приложений, REST API, React и основам безопасной разработки.',
    status: CourseStatus.PUBLISHED,
    enrollmentType: EnrollmentType.OPEN,
    isEmbeddable: true,
    modules: [
      {
        id: 'demo-module-web-1',
        title: 'Основы веб-приложений',
        description: 'HTTP, структура приложения и взаимодействие клиента с сервером.',
        order: 1,
        lessons: [
          {
            id: 'demo-lesson-web-http',
            title: 'HTTP и REST API',
            order: 1,
            content:
              'HTTP описывает обмен сообщениями между клиентом и сервером. REST API строится вокруг ресурсов, методов GET, POST, PATCH и DELETE, статусов ответа и предсказуемой структуры URL.',
          },
          {
            id: 'demo-lesson-web-auth',
            title: 'Аутентификация и JWT',
            order: 2,
            content:
              'JWT позволяет передавать подтверждённые сведения о пользователе между клиентом и сервером. Токен подписывается секретом, хранит роль пользователя и применяется для защиты маршрутов.',
          },
        ],
      },
      {
        id: 'demo-module-web-2',
        title: 'Интерфейс на React',
        description: 'Компоненты, состояние, маршрутизация и работа с API.',
        order: 2,
        lessons: [
          {
            id: 'demo-lesson-web-react',
            title: 'Компоненты и состояние',
            order: 1,
            content:
              'React-приложение разбивается на компоненты. Состояние описывает изменяемые данные интерфейса, а эффекты используются для загрузки данных и синхронизации с внешними источниками.',
          },
          {
            id: 'demo-lesson-web-forms',
            title: 'Формы и валидация',
            order: 2,
            content:
              'Формы должны проверять обязательные поля, отображать ошибки рядом с вводом и блокировать некорректную отправку данных. Серверная валидация остаётся обязательной даже при наличии клиентской.',
          },
        ],
      },
    ],
  },
  {
    id: 'demo-course-db',
    creatorId: 'demo-teacher-main',
    title: 'Базы данных для прикладных систем',
    description:
      'Курс о проектировании реляционной модели, SQL-запросах, транзакциях и использовании ORM на примере Prisma.',
    status: CourseStatus.PUBLISHED,
    enrollmentType: EnrollmentType.BY_REQUEST,
    isEmbeddable: false,
    modules: [
      {
        id: 'demo-module-db-1',
        title: 'Реляционная модель',
        description: 'Таблицы, ключи, связи и нормализация.',
        order: 1,
        lessons: [
          {
            id: 'demo-lesson-db-keys',
            title: 'Первичные и внешние ключи',
            order: 1,
            content:
              'Первичный ключ уникально идентифицирует строку таблицы. Внешний ключ связывает запись с другой таблицей и помогает поддерживать ссылочную целостность данных.',
          },
          {
            id: 'demo-lesson-db-sql',
            title: 'SQL-запросы и агрегаты',
            order: 2,
            content:
              'SQL используется для выборки, фильтрации и агрегации данных. GROUP BY группирует строки, а COUNT, AVG, SUM и MAX вычисляют сводные показатели.',
          },
        ],
      },
    ],
  },
  {
    id: 'demo-course-qa',
    creatorId: 'demo-teacher-qa',
    title: 'Тестирование программного обеспечения',
    description:
      'Вводный курс по уровням тестирования, тест-дизайну, автоматизации и анализу результатов проверок.',
    status: CourseStatus.PUBLISHED,
    enrollmentType: EnrollmentType.OPEN,
    isEmbeddable: true,
    modules: [
      {
        id: 'demo-module-qa-1',
        title: 'Фундамент тестирования',
        description: 'Цели, уровни и техники тестирования.',
        order: 1,
        lessons: [
          {
            id: 'demo-lesson-qa-levels',
            title: 'Уровни тестирования',
            order: 1,
            content:
              'Модульное тестирование проверяет отдельные функции, интеграционное — взаимодействие компонентов, системное — приложение целиком, а приёмочное — соответствие ожиданиям заказчика.',
          },
          {
            id: 'demo-lesson-qa-cases',
            title: 'Тест-кейсы и чек-листы',
            order: 2,
            content:
              'Тест-кейс фиксирует предусловия, шаги, ожидаемый результат и фактический результат. Чек-лист легче поддерживать, когда проверка не требует строгой пошаговой детализации.',
          },
        ],
      },
    ],
  },
];

const tests = [
  {
    id: 'demo-test-web-http',
    creatorId: 'demo-teacher-main',
    lessonId: 'demo-lesson-web-http',
    title: 'Проверка знаний: HTTP и REST',
    description: 'Короткий тест по методам HTTP и принципам REST API.',
    status: TestStatus.PUBLISHED,
    type: TestType.TEST,
    access: TestAccess.ENROLLED,
    isEmbeddable: true,
    maxAttempts: 3,
    questions: [
      {
        id: 'demo-q-web-http-1',
        text: 'Какой HTTP-метод обычно используется для получения ресурса без изменения состояния сервера?',
        type: QuestionType.MULTIPLE_CHOICE,
        options: ['GET', 'POST', 'PATCH', 'DELETE'],
        correctAnswer: 'GET',
        explanation: 'GET предназначен для безопасного чтения ресурса.',
        order: 1,
      },
      {
        id: 'demo-q-web-http-2',
        text: 'REST API должен использовать понятные URL ресурсов и стандартные HTTP-методы.',
        type: QuestionType.TRUE_FALSE,
        options: ['true', 'false'],
        correctAnswer: 'true',
        explanation: 'Это один из базовых принципов REST-подхода.',
        order: 2,
      },
      {
        id: 'demo-q-web-http-3',
        text: 'Зачем API возвращает HTTP-статусы ответа?',
        type: QuestionType.TEXT,
        options: [],
        correctAnswer: 'Чтобы клиент понимал результат обработки запроса: успех, ошибку валидации, отсутствие ресурса или ошибку сервера.',
        explanation: 'Статусы делают контракт API предсказуемым для клиента.',
        order: 3,
      },
    ],
  },
  {
    id: 'demo-test-web-final',
    creatorId: 'demo-teacher-main',
    lessonId: 'demo-lesson-web-react',
    title: 'Итоговый тест по веб-разработке',
    description: 'Проверяет понимание клиент-серверной архитектуры, JWT и React.',
    status: TestStatus.PUBLISHED,
    type: TestType.TEST,
    access: TestAccess.ENROLLED,
    isEmbeddable: true,
    maxAttempts: 2,
    questions: [
      {
        id: 'demo-q-web-final-1',
        text: 'Где должна выполняться критичная проверка прав доступа?',
        type: QuestionType.MULTIPLE_CHOICE,
        options: ['Только на клиенте', 'На сервере', 'В CSS', 'В локальном хранилище браузера'],
        correctAnswer: 'На сервере',
        explanation: 'Клиентский код можно изменить, поэтому авторизация должна проверяться сервером.',
        order: 1,
      },
      {
        id: 'demo-q-web-final-2',
        text: 'React-компоненты помогают разделять интерфейс на переиспользуемые части.',
        type: QuestionType.TRUE_FALSE,
        options: ['true', 'false'],
        correctAnswer: 'true',
        explanation: 'Компонентная модель — основной способ декомпозиции интерфейса в React.',
        order: 2,
      },
      {
        id: 'demo-q-web-final-3',
        text: 'Что хранит JWT в учебной системе?',
        type: QuestionType.TEXT,
        options: [],
        correctAnswer: 'Подписанные сведения о пользователе, например идентификатор, email и роль.',
        explanation: 'JWT используется сервером для идентификации пользователя и проверки роли.',
        order: 3,
      },
    ],
  },
  {
    id: 'demo-test-db-sql',
    creatorId: 'demo-teacher-main',
    lessonId: 'demo-lesson-db-sql',
    title: 'SQL и агрегаты',
    description: 'Тест по выборкам, группировке и агрегатным функциям.',
    status: TestStatus.PUBLISHED,
    type: TestType.TEST,
    access: TestAccess.ENROLLED,
    isEmbeddable: false,
    maxAttempts: 3,
    questions: [
      {
        id: 'demo-q-db-sql-1',
        text: 'Какая конструкция SQL используется для группировки строк?',
        type: QuestionType.MULTIPLE_CHOICE,
        options: ['ORDER BY', 'GROUP BY', 'WHERE', 'LIMIT'],
        correctAnswer: 'GROUP BY',
        explanation: 'GROUP BY объединяет строки в группы перед применением агрегатов.',
        order: 1,
      },
      {
        id: 'demo-q-db-sql-2',
        text: 'COUNT(*) возвращает количество строк в группе или результате запроса.',
        type: QuestionType.TRUE_FALSE,
        options: ['true', 'false'],
        correctAnswer: 'true',
        explanation: 'COUNT(*) — стандартная агрегатная функция подсчёта строк.',
        order: 2,
      },
    ],
  },
  {
    id: 'demo-test-qa-levels',
    creatorId: 'demo-teacher-qa',
    lessonId: 'demo-lesson-qa-levels',
    title: 'Уровни тестирования',
    description: 'Проверка базовых понятий модульного, интеграционного и системного тестирования.',
    status: TestStatus.PUBLISHED,
    type: TestType.TEST,
    access: TestAccess.PUBLIC,
    isEmbeddable: true,
    maxAttempts: null,
    questions: [
      {
        id: 'demo-q-qa-levels-1',
        text: 'Какой уровень тестирования проверяет взаимодействие нескольких компонентов?',
        type: QuestionType.MULTIPLE_CHOICE,
        options: ['Модульное', 'Интеграционное', 'Приёмочное', 'Дымовое'],
        correctAnswer: 'Интеграционное',
        explanation: 'Интеграционные тесты фокусируются на связях между частями системы.',
        order: 1,
      },
      {
        id: 'demo-q-qa-levels-2',
        text: 'Системное тестирование рассматривает приложение как единое целое.',
        type: QuestionType.TRUE_FALSE,
        options: ['true', 'false'],
        correctAnswer: 'true',
        explanation: 'На системном уровне проверяется поведение всего приложения.',
        order: 2,
      },
    ],
  },
  {
    id: 'demo-test-entry',
    creatorId: 'demo-teacher-main',
    lessonId: null,
    title: 'Входная диагностика по цифровым навыкам',
    description: 'Самостоятельный тест без привязки к уроку.',
    status: TestStatus.PUBLISHED,
    type: TestType.TEST,
    access: TestAccess.PUBLIC,
    isEmbeddable: true,
    maxAttempts: null,
    questions: [
      {
        id: 'demo-q-entry-1',
        text: 'Что означает API?',
        type: QuestionType.MULTIPLE_CHOICE,
        options: ['Интерфейс программного взаимодействия', 'Формат базы данных', 'Тип шифрования', 'Стили страницы'],
        correctAnswer: 'Интерфейс программного взаимодействия',
        explanation: 'API задаёт правила взаимодействия программных компонентов.',
        order: 1,
      },
      {
        id: 'demo-q-entry-2',
        text: 'База данных нужна только для хранения изображений.',
        type: QuestionType.TRUE_FALSE,
        options: ['true', 'false'],
        correctAnswer: 'false',
        explanation: 'БД хранит разные структурированные данные приложения.',
        order: 2,
      },
    ],
  },
];

const attempts = [
  {
    id: 'demo-attempt-student-web-final',
    userId: 'demo-student-main',
    testId: 'demo-test-web-final',
    score: 100,
    completed: true,
    answers: [
      { questionId: 'demo-q-web-final-1', text: 'На сервере', isCorrect: true },
      { questionId: 'demo-q-web-final-2', text: 'true', isCorrect: true },
      {
        questionId: 'demo-q-web-final-3',
        text: 'JWT хранит подписанные данные пользователя: id, email и роль.',
        isCorrect: true,
        feedback: 'Ответ полный и соответствует эталону.',
      },
    ],
  },
  {
    id: 'demo-attempt-olga-web-final',
    userId: 'demo-student-olga',
    testId: 'demo-test-web-final',
    score: 67,
    completed: true,
    answers: [
      { questionId: 'demo-q-web-final-1', text: 'На сервере', isCorrect: true },
      { questionId: 'demo-q-web-final-2', text: 'false', isCorrect: false },
      {
        questionId: 'demo-q-web-final-3',
        text: 'Токен нужен для входа пользователя.',
        isCorrect: true,
        feedback: 'Смысл верный, но не хватает упоминания подписанных данных и роли.',
      },
    ],
  },
  {
    id: 'demo-attempt-dmitry-web-final-active',
    userId: 'demo-student-dmitry',
    testId: 'demo-test-web-final',
    score: null,
    completed: false,
    answers: [],
  },
  {
    id: 'demo-attempt-student-db-sql',
    userId: 'demo-student-main',
    testId: 'demo-test-db-sql',
    score: 50,
    completed: true,
    answers: [
      { questionId: 'demo-q-db-sql-1', text: 'ORDER BY', isCorrect: false },
      { questionId: 'demo-q-db-sql-2', text: 'true', isCorrect: true },
    ],
  },
  {
    id: 'demo-attempt-olga-entry',
    userId: 'demo-student-olga',
    testId: 'demo-test-entry',
    score: 100,
    completed: true,
    answers: [
      { questionId: 'demo-q-entry-1', text: 'Интерфейс программного взаимодействия', isCorrect: true },
      { questionId: 'demo-q-entry-2', text: 'false', isCorrect: true },
    ],
  },
];

async function seedUsers() {
  for (const user of users) {
    const hashedPassword = await bcrypt.hash(user.password, 10);
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        password: hashedPassword,
        bio: user.bio || null,
        isActive: true,
        personalDataConsentAt: now,
        personalDataConsentVersion: '1.0',
        privacyPolicyAcceptedAt: now,
        privacyPolicyVersion: '1.0',
      },
      create: {
        id: user.id,
        email: user.email,
        password: hashedPassword,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        bio: user.bio || null,
        isActive: true,
        personalDataConsentAt: now,
        personalDataConsentVersion: '1.0',
        privacyPolicyAcceptedAt: now,
        privacyPolicyVersion: '1.0',
      },
    });
  }
}

async function resetDemoContent() {
  await prisma.testAttempt.deleteMany({ where: { id: { in: demoAttemptIds } } });
  await prisma.test.deleteMany({ where: { id: { in: standaloneTestIds } } });
  await prisma.course.deleteMany({ where: { id: { in: demoCourseIds } } });
  await prisma.notification.deleteMany({ where: { userId: { in: users.map((user) => user.id) } } });
  await prisma.group.deleteMany({ where: { id: 'demo-group-web-1' } });
}

async function seedCourses() {
  for (const course of courses) {
    await prisma.course.create({
      data: {
        id: course.id,
        title: course.title,
        description: course.description,
        status: course.status,
        enrollmentType: course.enrollmentType,
        isEmbeddable: course.isEmbeddable,
        creatorId: course.creatorId,
        modules: {
          create: course.modules.map((module) => ({
            id: module.id,
            title: module.title,
            description: module.description,
            order: module.order,
            lessons: {
              create: module.lessons.map((lesson) => ({
                id: lesson.id,
                title: lesson.title,
                content: lesson.content,
                order: lesson.order,
              })),
            },
          })),
        },
      },
    });
  }
}

async function seedTests() {
  for (const test of tests) {
    await prisma.test.create({
      data: {
        id: test.id,
        title: test.title,
        description: test.description,
        status: test.status,
        type: test.type,
        access: test.access,
        isEmbeddable: test.isEmbeddable,
        maxAttempts: test.maxAttempts,
        creatorId: test.creatorId,
        lessonId: test.lessonId,
        questions: {
          create: test.questions.map((question) => ({
            id: question.id,
            text: question.text,
            type: question.type,
            options: question.options,
            correctAnswer: question.correctAnswer,
            explanation: question.explanation,
            order: question.order,
            showStats: true,
          })),
        },
      },
    });
  }
}

async function seedEnrollmentsAndProgress() {
  const enrollments = [
    ['demo-student-main', 'demo-course-web'],
    ['demo-student-main', 'demo-course-db'],
    ['demo-student-olga', 'demo-course-web'],
    ['demo-student-olga', 'demo-course-qa'],
    ['demo-student-dmitry', 'demo-course-web'],
    ['demo-student-dmitry', 'demo-course-qa'],
  ];

  for (const [userId, courseId] of enrollments) {
    await prisma.enrollment.upsert({
      where: { userId_courseId: { userId, courseId } },
      update: {},
      create: { userId, courseId },
    });
  }

  const progress = [
    ['demo-student-main', 'demo-lesson-web-http', true],
    ['demo-student-main', 'demo-lesson-web-auth', true],
    ['demo-student-main', 'demo-lesson-web-react', true],
    ['demo-student-main', 'demo-lesson-web-forms', false],
    ['demo-student-main', 'demo-lesson-db-keys', true],
    ['demo-student-main', 'demo-lesson-db-sql', true],
    ['demo-student-olga', 'demo-lesson-web-http', true],
    ['demo-student-olga', 'demo-lesson-web-auth', true],
    ['demo-student-olga', 'demo-lesson-web-react', false],
    ['demo-student-olga', 'demo-lesson-qa-levels', true],
    ['demo-student-dmitry', 'demo-lesson-web-http', true],
    ['demo-student-dmitry', 'demo-lesson-web-auth', false],
    ['demo-student-dmitry', 'demo-lesson-qa-levels', false],
  ];

  for (const [userId, lessonId, completed] of progress) {
    await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId } },
      update: {
        completed,
        completedAt: completed ? now : null,
      },
      create: {
        userId,
        lessonId,
        completed,
        completedAt: completed ? now : null,
      },
    });
  }
}

async function seedAttempts() {
  for (const attempt of attempts) {
    await prisma.testAttempt.create({
      data: {
        id: attempt.id,
        userId: attempt.userId,
        testId: attempt.testId,
        score: attempt.score,
        completed: attempt.completed,
        answers: {
          create: attempt.answers.map((answer, index) => ({
            id: `${attempt.id}-answer-${index + 1}`,
            questionId: answer.questionId,
            text: answer.text,
            isCorrect: answer.isCorrect,
            feedback: answer.feedback || null,
          })),
        },
      },
    });
  }
}

async function seedExtras() {
  await prisma.courseCoAuthor.upsert({
    where: {
      courseId_userId: {
        courseId: 'demo-course-web',
        userId: 'demo-teacher-qa',
      },
    },
    update: {
      canManageTests: true,
      canManageAssignments: true,
      fullAccess: false,
    },
    create: {
      courseId: 'demo-course-web',
      userId: 'demo-teacher-qa',
      canManageTests: true,
      canManageAssignments: true,
      fullAccess: false,
    },
  });

  await prisma.group.create({
    data: {
      id: 'demo-group-web-1',
      name: 'Веб-разработка, группа 401',
      description: 'Демонстрационная учебная группа для курса по веб-разработке.',
      creatorId: 'demo-teacher-main',
      members: {
        create: [
          { userId: 'demo-student-main' },
          { userId: 'demo-student-olga' },
          { userId: 'demo-student-dmitry' },
        ],
      },
    },
  });

  await prisma.notification.createMany({
    data: [
      {
        userId: 'demo-student-main',
        type: NotificationType.TEST_COMPLETED,
        title: 'Тест завершён',
        message: 'Вы набрали 100% за итоговый тест по веб-разработке.',
        isRead: false,
        data: JSON.stringify({ testId: 'demo-test-web-final' }),
      },
      {
        userId: 'demo-student-olga',
        type: NotificationType.NEW_LESSON,
        title: 'Новый урок',
        message: 'В курсе по тестированию доступен урок про тест-кейсы.',
        isRead: false,
        data: JSON.stringify({ lessonId: 'demo-lesson-qa-cases' }),
      },
      {
        userId: 'demo-teacher-main',
        type: NotificationType.ENROLLMENT,
        title: 'Активность студентов',
        message: 'Студенты начали проходить итоговый тест по веб-разработке.',
        isRead: true,
        data: JSON.stringify({ courseId: 'demo-course-web' }),
      },
    ],
  });
}

async function main() {
  await seedUsers();
  await resetDemoContent();
  await seedCourses();
  await seedTests();
  await seedEnrollmentsAndProgress();
  await seedAttempts();
  await seedExtras();

  const [userCount, courseCount, lessonCount, testCount, attemptCount] = await Promise.all([
    prisma.user.count(),
    prisma.course.count(),
    prisma.lesson.count(),
    prisma.test.count(),
    prisma.testAttempt.count(),
  ]);

  console.log('Seed completed');
  console.table({
    users: userCount,
    courses: courseCount,
    lessons: lessonCount,
    tests: testCount,
    testAttempts: attemptCount,
  });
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
