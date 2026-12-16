const prisma = require("../config/prisma.js");
const AppError = require("../utils/appError.js");

const MAX_ADDRESSES = 5;
// Only these columns can be set from a request (never userId, id or deletedAt).
const EDITABLE = ["type", "label", "firstName", "lastName", "isDefault", "mobile", "address1", "address2", "city", "state", "country", "postalCode"];
const pickEditable = (data) => Object.fromEntries(EDITABLE.filter((key) => data[key] !== undefined).map((key) => [key, data[key]]));


const createAddress = async (data) => {
  const userId = Number(data.userId);
  return prisma.$transaction(async (tx) => {
    const count = await tx.address.count({ where: { userId, deletedAt: null } });
    if (count >= MAX_ADDRESSES) {
      throw new AppError(`You can save up to ${MAX_ADDRESSES} addresses. Delete one to add another.`, 400);
    }
    const values = pickEditable(data);
    // The first address is the default automatically.
    const isDefault = Boolean(values.isDefault) || count === 0;
    if (isDefault) {
      await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
    }
    return tx.address.create({ data: { ...values, isDefault, userId } });
  });
};

// Only the owner can change an address, and a deleted one can't be edited.
const updateAddress = async (data, id, userId) => {
  userId = Number(userId);
  return prisma.$transaction(async (tx) => {
    const address = await tx.address.findFirst({ where: { id: Number(id), userId, deletedAt: null } });
    if (!address) {
      throw new AppError("Address not found.", 404);
    }
    const values = pickEditable(data);
    if (values.isDefault === false && address.isDefault) {
      delete values.isDefault; // keep one default; pick another address to move it
    }
    if (values.isDefault) {
      await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
    }
    return tx.address.update({ where: { id: address.id }, data: values });
  });
};
const getAddresses = async(userId)=> {
    return await prisma.address.findMany({
        where : {userId : userId, deletedAt : null},
        // Default first, then newest.
        orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }]
    })
}
const deleteAddress = async (addressId,userId ) => {
  return prisma.$transaction(async (tx) => {
    const address = await tx.address.findFirst({
      where: {
        id: Number(addressId),
        userId : Number(userId),
        deletedAt: null,
      },
    });

    if (!address) {
      throw new AppError("Address not found.", 404);
    }

    // Soft delete
    await tx.address.update({
      where: {
        id: address.id,
      },
      data: {
        deletedAt: new Date(),
        isDefault: false,
      },
    });

    // If deleted address was default,
    // find the oldest remaining address
    if (address.isDefault) {
      const nextDefaultAddress = await tx.address.findFirst({
        where: {
         userId : Number(userId),
          deletedAt: null,
          id: {
            not: address.id,
          },
        },
        orderBy: {
          createdAt: "asc",
        },
      });

      if (nextDefaultAddress) {
        await tx.address.update({
          where: {
            id: nextDefaultAddress.id,
          },
          data: {
            isDefault: true,
          },
        });
      }
    }
    return true;
  });
};
const getAddress = async (id, userId) => {
  const address = await validateAddressById(id, userId);
  if (!address) {
    throw new AppError("That delivery address no longer exists. Please choose another.", 404);
  }
  return address;
};

const validateAddressById = async (id,userId) => {
  return prisma.address.findFirst({
    where: { id: Number(id), userId: Number(userId), deletedAt: null },
  });
};

module.exports = {
  createAddress,
  getAddresses,
  updateAddress,
  deleteAddress,
  getAddress,
};