const SchoolAuditLog = require('../models/SchoolAuditLog');

const recordSchoolAudit = (actor, action, entityType, entityId, entityName, details = '') =>
  SchoolAuditLog.create({
    actorId: actor._id,
    actorName: actor.name,
    actorEmail: actor.email,
    action,
    entityType,
    entityId: String(entityId),
    entityName,
    details,
  });

module.exports = { recordSchoolAudit };
