import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import {
  addCartItem,
  deleteCartItem,
  fetchGroupOrderById,
  fetchMyCart,
  fetchMyOrders,
  updateCartItem,
} from '../services/orderService';

function buildCartKey(userId, orderId) {
  return `${userId || 'guest'}:${orderId}`;
}

export const loadMyOrdersThunk = createAsyncThunk(
  'orders/loadMyOrders',
  async (filters = { role: 'all', status: '' }, { rejectWithValue }) => {
    try {
      const data = await fetchMyOrders(filters);
      return Array.isArray(data) ? data : data.orders || [];
    } catch (err) {
      return rejectWithValue({
        message: err.message || 'تعذّر تحميل قائمة الطلبات',
        status: err.status || null,
      });
    }
  }
);

export const loadCurrentOrderThunk = createAsyncThunk(
  'orders/loadCurrentOrder',
  async (orderId, { rejectWithValue }) => {
    try {
      const data = await fetchGroupOrderById(orderId);
      return data.order || data;
    } catch (err) {
      return rejectWithValue({
        message: err.message || 'تعذّر تحميل تفاصيل الطلب',
        status: err.status || null,
      });
    }
  }
);

export const loadCartThunk = createAsyncThunk(
  'orders/loadCart',
  async ({ userId, orderId }, { rejectWithValue }) => {
    try {
      const data = await fetchMyCart(orderId);
      const cartData = data.cart || data;
      return {
        key: buildCartKey(userId, orderId),
        orderId,
        items: Array.isArray(cartData.items) ? cartData.items : [],
      };
    } catch (err) {
      return rejectWithValue({
        key: buildCartKey(userId, orderId),
        message: err.message || 'تعذّر تحميل السلة',
        status: err.status || null,
      });
    }
  }
);

export const addCartItemThunk = createAsyncThunk(
  'orders/addCartItem',
  async ({ userId, orderId, payload }, { rejectWithValue }) => {
    try {
      const data = await addCartItem(orderId, payload);
      const cartData = data.cart || data;
      if (Array.isArray(cartData?.items)) {
        return { key: buildCartKey(userId, orderId), items: cartData.items };
      }
      const fresh = await fetchMyCart(orderId);
      const freshCart = fresh.cart || fresh;
      return {
        key: buildCartKey(userId, orderId),
        items: Array.isArray(freshCart.items) ? freshCart.items : [],
      };
    } catch (err) {
      return rejectWithValue({
        message: err.message || 'تعذّر إضافة المنتج إلى السلة',
        code: err.code || null,
        status: err.status || null,
      });
    }
  }
);

export const updateCartItemThunk = createAsyncThunk(
  'orders/updateCartItem',
  async ({ userId, orderId, itemId, payload }, { rejectWithValue }) => {
    try {
      const data = await updateCartItem(orderId, itemId, payload);
      const cartData = data.cart || data;
      if (Array.isArray(cartData?.items)) {
        return { key: buildCartKey(userId, orderId), items: cartData.items };
      }
      const fresh = await fetchMyCart(orderId);
      const freshCart = fresh.cart || fresh;
      return {
        key: buildCartKey(userId, orderId),
        items: Array.isArray(freshCart.items) ? freshCart.items : [],
      };
    } catch (err) {
      return rejectWithValue({
        message: err.message || 'تعذّر تعديل العنصر',
        code: err.code || null,
        status: err.status || null,
      });
    }
  }
);

export const deleteCartItemThunk = createAsyncThunk(
  'orders/deleteCartItem',
  async ({ userId, orderId, itemId }, { rejectWithValue }) => {
    try {
      const data = await deleteCartItem(orderId, itemId);
      const cartData = data.cart || data;
      if (Array.isArray(cartData?.items)) {
        return { key: buildCartKey(userId, orderId), items: cartData.items };
      }
      const fresh = await fetchMyCart(orderId);
      const freshCart = fresh.cart || fresh;
      return {
        key: buildCartKey(userId, orderId),
        items: Array.isArray(freshCart.items) ? freshCart.items : [],
      };
    } catch (err) {
      return rejectWithValue({
        message: err.message || 'تعذّر حذف العنصر',
        code: err.code || null,
        status: err.status || null,
      });
    }
  }
);

const initialState = {
  ordersList: [],
  ordersLoading: false,
  ordersError: '',

  currentOrder: null,
  currentOrderLoading: false,
  currentOrderError: '',
  currentOrderErrorStatus: null,

  cartsByKey: {},
  cartLoadingByKey: {},
  cartErrorByKey: {},
};

const ordersSlice = createSlice({
  name: 'orders',
  initialState,
  reducers: {
    setCurrentOrder(state, action) {
      state.currentOrder = action.payload;
    },
    removeOrderFromState(state, action) {
      const { userId, orderId } = action.payload || {};
      if (!orderId) return;

      state.ordersList = state.ordersList.filter((o) => o.id !== orderId);
      if (state.currentOrder?.id === orderId) {
        state.currentOrder = null;
      }

      const key = buildCartKey(userId, orderId);
      delete state.cartsByKey[key];
      delete state.cartLoadingByKey[key];
      delete state.cartErrorByKey[key];
    },
    clearOrdersState() {
      return initialState;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadMyOrdersThunk.pending, (state) => {
        state.ordersLoading = true;
        state.ordersError = '';
      })
      .addCase(loadMyOrdersThunk.fulfilled, (state, action) => {
        state.ordersLoading = false;
        state.ordersList = action.payload;
      })
      .addCase(loadMyOrdersThunk.rejected, (state, action) => {
        state.ordersLoading = false;
        state.ordersError = action.payload?.message || 'تعذّر تحميل الطلبات';
      })

      .addCase(loadCurrentOrderThunk.pending, (state) => {
        state.currentOrderLoading = true;
        state.currentOrderError = '';
        state.currentOrderErrorStatus = null;
      })
      .addCase(loadCurrentOrderThunk.fulfilled, (state, action) => {
        state.currentOrderLoading = false;
        state.currentOrder = action.payload;
      })
      .addCase(loadCurrentOrderThunk.rejected, (state, action) => {
        state.currentOrderLoading = false;
        state.currentOrderError = action.payload?.message || 'تعذّر تحميل الطلب';
        state.currentOrderErrorStatus = action.payload?.status || null;
      })

      .addCase(loadCartThunk.pending, (state, action) => {
        const key = buildCartKey(action.meta.arg.userId, action.meta.arg.orderId);
        state.cartLoadingByKey[key] = true;
        state.cartErrorByKey[key] = '';
      })
      .addCase(loadCartThunk.fulfilled, (state, action) => {
        const { key, items } = action.payload;
        state.cartLoadingByKey[key] = false;
        state.cartsByKey[key] = items;
      })
      .addCase(loadCartThunk.rejected, (state, action) => {
        const key =
          action.payload?.key ||
          buildCartKey(action.meta.arg.userId, action.meta.arg.orderId);
        state.cartLoadingByKey[key] = false;
        state.cartErrorByKey[key] = action.payload?.message || 'تعذّر تحميل السلة';
      })

      .addCase(addCartItemThunk.fulfilled, (state, action) => {
        state.cartsByKey[action.payload.key] = action.payload.items;
      })
      .addCase(updateCartItemThunk.fulfilled, (state, action) => {
        state.cartsByKey[action.payload.key] = action.payload.items;
      })
      .addCase(deleteCartItemThunk.fulfilled, (state, action) => {
        state.cartsByKey[action.payload.key] = action.payload.items;
      });
  },
});

export const { setCurrentOrder, removeOrderFromState, clearOrdersState } =
  ordersSlice.actions;

const EMPTY_ITEMS = [];

export const selectCartItems = (state, userId, orderId) => {
  if (!userId || !orderId) return EMPTY_ITEMS;
  return state.orders.cartsByKey[buildCartKey(userId, orderId)] || EMPTY_ITEMS;
};

export const selectCartTotalQuantity = (state, userId, orderId) => {
  const items = selectCartItems(state, userId, orderId);
  return items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
};

export const selectCartSubtotalFils = (state, userId, orderId) => {
  const items = selectCartItems(state, userId, orderId);
  return items.reduce((sum, item) => {
    const lineTotal =
      item.lineTotalFils !== undefined
        ? Number(item.lineTotalFils)
        : Number(item.unitPriceFils || 0) * Number(item.quantity || 0);
    return sum + lineTotal;
  }, 0);
};

export const selectCartLoading = (state, userId, orderId) => {
  if (!userId || !orderId) return false;
  return Boolean(state.orders.cartLoadingByKey[buildCartKey(userId, orderId)]);
};

export const selectCartError = (state, userId, orderId) => {
  if (!userId || !orderId) return '';
  return state.orders.cartErrorByKey[buildCartKey(userId, orderId)] || '';
};

export default ordersSlice.reducer;