const prisma = require("../config/prisma.js");
const { incrementInventory } = require("../helpers/inventoryHelper.js");
const {
  createOrderStatusHistory,
} = require("../helpers/OrderStatusHistoryHelper");
const { buildMediaUrl } = require("../helpers/urlHelper.js");


const AppError = require("../utils/appError.js");

const createOrder = async (data, userId) => {
  const productIds = data.items.map((item) => Number(item.productId));

  const products = await prisma.product.findMany({
    where: {
      id: {
        in: productIds,
      },
      isEnabled: true,
    },
  });

  const productMap = new Map(products.map((product) => [product.id, product]));

  let totalAmount = 0;

  const orderItems = data.items.map((item) => {
    const product = productMap.get(Number(item.productId));

    if (!product) {
      throw new Error(`Product ${item.productId} not found`);
    }

    const qty = Number(item.qty);

    if (product.qty < qty) {
      throw new Error(
        `${product.title} has only ${product.qty} items available`,
      );
    }

    const totalPrice = product.price * qty;

    totalAmount += totalPrice;

    return {
      productId: product.id,
      productTitle: product.title,
      unitPrice: product.price,
      qty,
      totalPrice,
    };
  });

  return await prisma.$transaction(async (tx) => {
    const order = await tx.order.create({
      data: {
        userId,
        totalAmount,
      },
    });

    await tx.orderItem.createMany({
      data: orderItems.map((item) => ({
        ...item,
        orderId: order.id,
      })),
    });

    await Promise.all(
      orderItems.map((item) =>
        tx.product.update({
          where: {
            id: item.productId,
          },
          data: {
            qty: {
              decrement: item.qty,
            },
          },
        }),
      ),
    );
    await Promise.all(
      orderItems.map((item) =>
        tx.inventoryTransaction.create({
          data: {
            productId: item.productId,
            orderId: order.id,
            qty: -item.qty,
            type: "SALE",
            notes: `Order #${order.id}`,
          },
        }),
      ),
    );
    return await tx.order.findUnique({
      where: {
        id: order.id,
      },
      include: {
        items: true,
      },
    });
  });
};
const getUserOrders = async (userId) => {
  // const where = {}
  // if (user.role != 'ADMIN') {
  //   where.userId = user.userId;
  // }
  return prisma.order.findMany({
    where: {
      userId: Number(userId),
    },
    include: {
      items: true,
      payment: {
        select: {
          paymentMethod: true,
          paymentStatus: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });
};
const getOrderById = async (orderId) => {
  const order = await prisma.order.findUnique({
    where: {
      id: Number(orderId),
    },
    include: {
      items: {
       include: {
          variant: {
           include: {
              variantValues: {
               include: {
                 variant: true,
                  value: {
                    include: {
                     variantType : true,
                   }
                 },
               }
              },
              productMedia: {
                include: {
                  media: {
                    select: {
                      id: true,
                      storageKey: true,
                      url: true,
                    },
                  },
                },
              },
              product: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                },
              },
            },
          },
        },
      },
      user : true,
      payment: {
        select: {
          paymentMethod: true,
          paymentStatus: true,
        },
      },
    },
  });
  console.log(order);
    return {
    ...order,

    items: order.items.map((item) => ({
      ...item,

      variant: item.variant
        ? {
            ...item.variant,

            productMedia: item.variant.productMedia.map((productMedia) => ({
              ...productMedia,

              media: productMedia.media
                ? {
                    ...productMedia.media,

                    url: buildMediaUrl(
                      productMedia.media.storageKey
                    ),
                  }
                : null,
            })),
          }
        : null,
    })),
  };
};
const getOrderByOrderNumber = async (orderNumber,user) => {
  const where = {
    orderNumber : orderNumber,
  }
  if (user.role !== "ADMIN") {
    where.userId = user.userId;
  }
  const order = await prisma.order.findUnique({
   where,
    include: {
      items: {
        include: {
          variant: {
            include: {
              productMedia: {
                include: {
                  media: {
                    select: {
                      id: true,
                      storageKey: true,
                      url: true,
                    },
                  },
                },
              },
              product: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                },
              },
            },
          },
        },
      },

      payment: {
        select: {
          paymentMethod: true,
          paymentStatus: true,
        },
      },
    },
  });

  if (!order) {
    throw new AppError(
        "The order number is invalid or you do not have permission to access this order.",
        400,
      );
  }

  return {
    ...order,

    items: order.items.map((item) => ({
      ...item,

      variant: item.variant
        ? {
            ...item.variant,

            productMedia: item.variant.productMedia.map((productMedia) => ({
              ...productMedia,

              media: productMedia.media
                ? {
                    ...productMedia.media,

                    url: buildMediaUrl(
                      productMedia.media.storageKey
                    ),
                  }
                : null,
            })),
          }
        : null,
    })),
  };
};

const getAllOrders = async (query) => {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(
        Math.max(Number(query.limit) || 10, 1),
        100
    );

    const skip = (page - 1) * limit;

    const where = {};

    // ---------------------------------------------------------
    // Order Status
    // ---------------------------------------------------------
    if (query.status) {
        where.status = query.status;
    }

    // ---------------------------------------------------------
    // Order Number
    // ---------------------------------------------------------
    if (query.orderNumber?.trim()) {
        where.orderNumber = {
            contains: query.orderNumber.trim(),
        };
    }

    // ---------------------------------------------------------
    // Customer Name
    // ---------------------------------------------------------
    if (query.customer?.trim()) {
        where.fullName = {
            contains: query.customer.trim(),
        };
    }

    // ---------------------------------------------------------
    // Payment Filters
    // ---------------------------------------------------------
  if (query.paymentStatus || query.paymentMethod) {
      where.payment = {};

      if (query.paymentStatus) {
          where.payment.paymentStatus = query.paymentStatus;
      }

      if (query.paymentMethod) {
          if (query.paymentMethod === "COD") {
              where.payment.paymentMethod = "COD";
          } else if (query.paymentMethod === "OTHER") {
              where.payment.paymentMethod = {
                  not: "COD",
              };
          }
      }
  }

    // ---------------------------------------------------------
    // Date Filters
    // ---------------------------------------------------------
    if (query.date) {
        const start = new Date(query.date);

        if (!Number.isNaN(start.getTime())) {
            const end = new Date(start);
            end.setDate(end.getDate() + 1);

            where.createdAt = {
                gte: start,
                lt: end,
            };
        }
    } else if (query.from || query.to) {
        where.createdAt = {};

        if (query.from) {
            const from = new Date(query.from);

            if (!Number.isNaN(from.getTime())) {
                where.createdAt.gte = from;
            }
        }

        if (query.to) {
            const to = new Date(query.to);

            if (!Number.isNaN(to.getTime())) {
                to.setDate(to.getDate() + 1);

                where.createdAt.lt = to;
            }
        }

        // Remove empty createdAt object
        if (Object.keys(where.createdAt).length === 0) {
            delete where.createdAt;
        }
    }
    // ---------------------------------------------------------
    // Query
    // ---------------------------------------------------------
    const [totalRecords, orders] = await prisma.$transaction([
        prisma.order.count({
            where,
        }),
        prisma.order.findMany({
            where,
            skip,
            take: limit,
            include: {
                items: true,
                payment: {
                    select: {
                        paymentMethod: true,
                        paymentStatus: true,
                    },
                },
            },
            orderBy: {
                createdAt: "desc",
            },
        }),
    ]);

    return {
        orders,
        pagination: {
            page,
            limit,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
        },
    };
};

const updateStatus = async (orderId, status) => {
  return await prisma.$transaction(async (tx) => {
    if (status == "CANCELLED") {
      const order = await tx.order.findUnique({
        where: { id: Number(orderId) },
        include: {
          items: {
            include: {
              product: {
                include: {
                  variants: true,
                },
              },
            },
          },
        },
      });
      if (order.status == "SHIPPED") {
        throw new AppError(
          "The order has already been shipped and therefore cannot be cancelled.",
          400,
        );
      }
      if (order.items) {
        await incrementInventory(tx, order.id, order.items);
      }
    }
    const historyData = {
      orderId: Number(orderId),
      status: status,
    };
    await createOrderStatusHistory(tx, historyData);
    return await tx.order.update({
      where: { id: Number(orderId) },
      data: { status: status },
    });
  });
};
const cancelOrder = async (id, userId, remark) => {
  const order = await prisma.order.findUnique({
    where: { id: Number(id), userId: Number(userId) },
  });
  if (order) {
    return await prisma.$transaction(async (tx) => {
      if (order.status == "CANCELLED") {
        throw new AppError("The order is already cancelled.", 400);
      }
      if (order.status == "PENDING") {
        if (order.items) {
          await incrementInventory(tx, order.id, order.items);
        }
      } else {
        throw new AppError(
          "The order can not be cancelled at this stage.",
          400,
        );
      }
      const historyData = {
        orderId: Number(id),
        status: "CANCELLED",
        remarks: remark,
      };
      await createOrderStatusHistory(tx, historyData);
      return await tx.order.update({
        where: { id: Number(id) },
        data: { status: "CANCELLED" },
      });
    });
  } else {
    throw new AppError("Order does not found", 404);
  }
};

module.exports = {
  createOrder,
  getUserOrders,
  getOrderById,
  getAllOrders,
  updateStatus,
  cancelOrder,
  getOrderByOrderNumber
};