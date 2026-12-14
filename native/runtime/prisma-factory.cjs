const { prisma } = require("./database.cjs");
exports.PrismaClient = class { constructor() { return prisma; } };
