/** Same envelope the old API used for most endpoints: HTTP 200 with a responseCode inside. */
export class BaseResponse<T> {
  responseCode: number | null = null;
  responseMessage: string | null = null;
  data: T | null = null;

  static success<T>(data: T, message = 'Success') {
    const r = new BaseResponse<T>();
    r.responseCode = 200;
    r.responseMessage = message;
    r.data = data;
    return r;
  }
  static fail<T = any>(code: number, message: string) {
    const r = new BaseResponse<T>();
    r.responseCode = code;
    r.responseMessage = message;
    return r;
  }
  static badRequest<T = any>(m = 'Bad Request') { return BaseResponse.fail<T>(400, m); }
  static notFound<T = any>(m = 'Not Found') { return BaseResponse.fail<T>(404, m); }
  static error<T = any>(m = 'Something went wrong.') { return BaseResponse.fail<T>(500, m); }
}
