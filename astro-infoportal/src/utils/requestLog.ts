// With invocation logs off, these lines are the only per-request record of a failure.
export async function logServerErrors(
  request: Request,
  next: () => Promise<Response>,
): Promise<Response> {
  const { method } = request;
  const path = new URL(request.url).pathname;
  try {
    const response = await next();
    if (response.status >= 500) {
      console.error(`${method} ${path} ${response.status}`);
    }
    return response;
  } catch (error) {
    console.error(`${method} ${path} threw`, error);
    throw error;
  }
}
