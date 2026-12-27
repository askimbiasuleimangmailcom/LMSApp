const auditDateFilter = (query) => {
  const filter = {};
  const createdAt = {};

  for (const [parameter, operator] of [['from', '$gte'], ['to', '$lte']]) {
    const value = query?.[parameter];
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || value.length > 40) {
      const error = new Error(`Enter a valid audit ${parameter} date and time`);
      error.statusCode = 400;
      throw error;
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      const error = new Error(`Enter a valid audit ${parameter} date and time`);
      error.statusCode = 400;
      throw error;
    }
    createdAt[operator] = date;
  }

  if (createdAt.$gte && createdAt.$lte && createdAt.$gte > createdAt.$lte) {
    const error = new Error('The audit start date and time must be before the end date and time');
    error.statusCode = 400;
    throw error;
  }
  if (Object.keys(createdAt).length) filter.createdAt = createdAt;
  return filter;
};

module.exports = auditDateFilter;
