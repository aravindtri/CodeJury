// Mock for the ESM-only octokit package
export const Octokit = jest.fn().mockImplementation(() => ({
  rest: {
    pulls: {
      get: jest.fn(),
      listFiles: jest.fn(),
    },
    repos: {
      getContent: jest.fn(),
    },
    issues: {
      createComment: jest.fn(),
    },
  },
}));
