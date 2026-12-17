const mongoose = require('mongoose');
const { configurableRoles } = require('../utils/permissionCatalog');

const permissionEntrySchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    allowed: { type: Boolean, required: true },
  },
  { _id: false }
);

const rolePermissionSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: configurableRoles,
      required: true,
      unique: true,
    },
    permissions: {
      type: [permissionEntrySchema],
      default: [],
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RolePermission', rolePermissionSchema);
