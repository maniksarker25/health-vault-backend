import { ZodError, ZodIssue } from 'zod';
import { TErrorSources, TGenericErrorResponse } from '../interface/error';

const handleZodError = (err: ZodError): TGenericErrorResponse => {
  const errorSources: TErrorSources = err.issues.map((issue: ZodIssue) => {
    return {
      path: issue?.path.filter((p) => p !== 'body').join('.'),
      message: issue.message,
    };
  });

  const statusCode = 400;

  return {
    statusCode,
    message: errorSources.length
      ? `${errorSources[0].path ? errorSources[0].path + ': ' : ''}${errorSources[0].message}`
      : 'Validation Error',
    errorSources,
  };
};

export default handleZodError;
