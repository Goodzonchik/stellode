import { ArgumentsHost, ConflictException, HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';

type JsonBody = Record<string, unknown>;

type MockResponse = {
  status: jest.Mock<{ json: jest.Mock<void, [JsonBody]> }, [number]>;
  json: jest.Mock<void, [JsonBody]>;
};

const createMockResponse = (): MockResponse => {
  const json = jest.fn<void, [JsonBody]>();
  const status = jest.fn<{ json: jest.Mock<void, [JsonBody]> }, [number]>(() => ({ json }));
  return { status, json };
};

const createArgumentsHost = (response: MockResponse): ArgumentsHost =>
  ({
    switchToHttp: () => ({
      getResponse: () => response,
    }),
  }) as ArgumentsHost;

describe('HttpExceptionFilter', () => {
  it('keeps HttpException status and body unchanged', () => {
    const filter = new HttpExceptionFilter();
    const response = createMockResponse();
    const host = createArgumentsHost(response);

    filter.catch(new ConflictException('duplicate version'), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(response.json).toHaveBeenCalledWith({
      message: 'duplicate version',
      error: 'Conflict',
      statusCode: HttpStatus.CONFLICT,
    });
  });

  it('maps database connectivity errors to 503', () => {
    const filter = new HttpExceptionFilter();
    const response = createMockResponse();
    const host = createArgumentsHost(response);

    filter.catch({ code: 'Neo.ClientError.General.ServiceUnavailable' }, host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: HttpStatus.SERVICE_UNAVAILABLE,
      message: 'База данных временно недоступна. Попробуйте позже.',
    });
  });

  it('maps unexpected Error to 500', () => {
    const filter = new HttpExceptionFilter();
    const response = createMockResponse();
    const host = createArgumentsHost(response);

    filter.catch(new TypeError('unexpected failure'), host);

    expect(response.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    });
  });
});
