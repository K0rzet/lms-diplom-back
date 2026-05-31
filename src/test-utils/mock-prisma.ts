type MockModel = Record<string, jest.Mock>;

const model = (...methods: string[]): MockModel =>
  methods.reduce<MockModel>((acc, method) => {
    acc[method] = jest.fn();
    return acc;
  }, {});

export const createMockPrisma = () => ({
  user: model('findUnique', 'findFirst', 'findMany', 'create', 'update', 'delete', 'count', 'groupBy'),
  course: model('findUnique', 'findFirst', 'findMany', 'create', 'update', 'delete', 'count'),
  module: model('findUnique', 'findMany', 'create', 'update', 'delete'),
  lesson: model('findUnique', 'findMany', 'create', 'update', 'delete'),
  lessonProgress: model('findUnique', 'findMany', 'create', 'update', 'count'),
  lessonAttachment: model('findUnique', 'findMany', 'create', 'delete'),
  test: model('findUnique', 'findFirst', 'findMany', 'create', 'update', 'delete', 'count'),
  question: model('findMany', 'create', 'update', 'delete', 'deleteMany'),
  testAttempt: model('findUnique', 'findFirst', 'findMany', 'create', 'update', 'count', 'aggregate'),
  answer: model('findMany', 'findUnique', 'create', 'update'),
  answerFile: model('create'),
  assignment: model('findUnique', 'findMany', 'create', 'update', 'delete'),
  assignmentSubmission: model('findUnique', 'findMany', 'create', 'update'),
  submissionFile: model('createMany'),
  notification: model('findMany', 'create', 'createMany', 'updateMany', 'count'),
  group: model('findUnique', 'findMany', 'create', 'update', 'delete'),
  groupMember: model('findUnique', 'create', 'delete'),
  courseCoAuthor: model('findUnique', 'findMany', 'create', 'update', 'delete'),
  courseInvitation: model('findUnique', 'findMany', 'create', 'update', 'delete'),
  enrollment: model('findUnique', 'findMany', 'create', 'count'),
  enrollmentRequest: model('findUnique', 'findMany', 'create', 'update'),
  allowedDomain: model('findUnique', 'findFirst', 'findMany', 'create', 'update', 'delete'),
  integrationKey: model('findUnique', 'findFirst', 'findMany', 'create', 'update', 'delete'),
  embedSession: model('findUnique', 'create', 'update'),
  chatMessage: model('findMany', 'create', 'deleteMany', 'count'),
  $queryRawUnsafe: jest.fn(),
});

export type PrismaMock = ReturnType<typeof createMockPrisma>;
