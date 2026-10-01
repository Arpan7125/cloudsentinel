/**
 * Standardized API response envelope.
 * Every route returns one of these three shapes — no exceptions.
 *
 * Success:   { success: true,  data, meta }
 * Paginated: { success: true,  data, meta: { total, page, pageSize, totalPages, timestamp } }
 * Error:     { success: false, error: { message, code, status, issues }, meta }
 */
export const ApiResponse = {
  success(data, meta = {}) {
    return {
      success: true,
      data,
      meta: { timestamp: new Date().toISOString(), ...meta },
    };
  },

  paginated(data, { total, page, pageSize }) {
    return ApiResponse.success(data, {
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    });
  },

  error(message, code = 'ERR_INTERNAL', status = 500, issues = []) {
    return {
      success: false,
      error: { message, code, status, issues },
      meta: { timestamp: new Date().toISOString() },
    };
  },
};
