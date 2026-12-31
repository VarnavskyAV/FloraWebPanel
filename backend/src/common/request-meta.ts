export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

export const getRequestMeta = (req: {
  ip?: string;
  headers?: Record<string, unknown>;
}): RequestMeta => {
  const ua = req.headers?.['user-agent'];
  return {
    ip: req.ip?.slice(0, 64),
    userAgent: typeof ua === 'string' ? ua.slice(0, 512) : undefined,
  };
};

