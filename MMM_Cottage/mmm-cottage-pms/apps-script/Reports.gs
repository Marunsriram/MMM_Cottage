/**
 * Reports.gs — Reports backend.
 *
 * Single endpoint (handleGetReportSummary) computes everything the
 * Reports page needs in one pass per sheet — Bookings, Expenses, and
 * Rooms are each read exactly once, per "do not duplicate calculations".
 *
 * Definitions (kept deliberately simple, no accounting/GST logic):
 *   Income   = sum of `total` for bookings with status "Completed",
 *              attributed to the date they actually checked out
 *              (falls back to check-in date if check-out is blank).
 *   Expenses = sum of `amount` from the Expenses sheet, attributed to
 *              each expense's own `date` field.
 *   Profit   = Income − Expenses. One formula, reused everywhere below.
 *
 * "Today" and "Current Month" cards always reflect the real calendar
 * today/month — they are NOT affected by the Start/End date filter.
 * The Start/End filter drives: Total/Completed/Cancelled Bookings,
 * Occupancy %, range Income/Expenses/Profit, and the Income vs Expense
 * chart. The Monthly Revenue trend chart always shows the last 6
 * calendar months, since a month-by-month trend isn't meaningfully
 * constrained by a day-level date filter.
 */

function todayIso_() {
  return Utilities.formatDate(new Date(), getBusinessTimeZone_(), 'yyyy-MM-dd');
}

function firstOfMonthIso_(dateObj) {
  var d = new Date(dateObj.getFullYear(), dateObj.getMonth(), 1);
  return Utilities.formatDate(d, getBusinessTimeZone_(), 'yyyy-MM-dd');
}

function monthLabelIso_(dateObj) {
  return Utilities.formatDate(dateObj, getBusinessTimeZone_(), 'yyyy-MM');
}

/** Sum of Completed bookings' total, attributed by (checkOutDate || checkInDate), within [from, to] inclusive. */
function sumIncomeInRange_(bookings, from, to) {
  var sum = 0;
  bookings.forEach(function (b) {
    if (b.status !== 'Completed') return;
    var attributionDate = b.checkOutDate || b.checkInDate;
    if (!attributionDate) return;
    if (attributionDate >= from && attributionDate <= to) {
      sum += Number(b.total) || 0;
    }
  });
  return sum;
}

/** Sum of expense amounts, attributed by their own date, within [from, to] inclusive. */
function sumExpensesInRange_(expenses, from, to) {
  var sum = 0;
  expenses.forEach(function (e) {
    if (e.date && e.date >= from && e.date <= to) {
      sum += Number(e.amount) || 0;
    }
  });
  return sum;
}

function countDaysInclusive_(fromIso, toIso) {
  var ms = new Date(toIso) - new Date(fromIso);
  return Math.max(1, Math.round(ms / 86400000) + 1);
}

/**
 * Occupancy % for [from, to]: total occupied room-nights (from
 * CheckedIn/Completed bookings overlapping the range) divided by
 * (active room count x days in range).
 */
function computeOccupancy_(bookings, activeRoomCount, from, to) {
  if (activeRoomCount === 0) return 0;

  var rangeStart = new Date(from);
  var rangeEnd = new Date(to);
  var totalDays = countDaysInclusive_(from, to);
  var occupiedRoomNights = 0;

  bookings.forEach(function (b) {
    if (b.status !== 'CheckedIn' && b.status !== 'Completed') return;
    if (!b.checkInDate || !b.checkOutDate) return;

    var stayStart = new Date(b.checkInDate);
    var stayEnd = new Date(b.checkOutDate);
    var overlapStart = stayStart > rangeStart ? stayStart : rangeStart;
    // +1 day on rangeEnd so a range end-date is treated as inclusive of that whole day.
    var inclusiveRangeEnd = new Date(rangeEnd.getTime() + 86400000);
    var overlapEnd = stayEnd < inclusiveRangeEnd ? stayEnd : inclusiveRangeEnd;

    var overlapNights = Math.round((overlapEnd - overlapStart) / 86400000);
    if (overlapNights > 0) occupiedRoomNights += overlapNights;
  });

  var totalRoomNights = activeRoomCount * totalDays;
  var pct = (occupiedRoomNights / totalRoomNights) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)) * 10) / 10; // 1 decimal, clamped 0-100
}

function buildMonthlyRevenueTrend_(bookings, monthsBack) {
  var now = new Date();
  var buckets = []; // [{key:'2026-03', label:'Mar 2026', revenue:0}, ...] oldest -> newest
  for (var i = monthsBack - 1; i >= 0; i--) {
    var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      key: monthLabelIso_(d),
      label: Utilities.formatDate(d, getBusinessTimeZone_(), 'MMM yyyy'),
      revenue: 0
    });
  }
  var bucketByKey = {};
  buckets.forEach(function (bucket) { bucketByKey[bucket.key] = bucket; });

  bookings.forEach(function (b) {
    if (b.status !== 'Completed') return;
    var attributionDate = b.checkOutDate || b.checkInDate;
    if (!attributionDate) return;
    var key = String(attributionDate).slice(0, 7); // 'yyyy-MM'
    if (bucketByKey[key]) bucketByKey[key].revenue += Number(b.total) || 0;
  });

  return buckets;
}

function handleGetReportSummary(params) {
  var bookings = readAllRows_(SHEET_NAMES.BOOKINGS).map(function (b) {
    b.total = b.total === '' ? 0 : Number(b.total) || 0;
    return b;
  });
  var expenses = readAllRows_(SHEET_NAMES.EXPENSES).map(function (e) {
    e.amount = Number(e.amount) || 0;
    return e;
  });
  var activeRooms = readAllRows_(SHEET_NAMES.ROOMS).filter(function (r) {
    return r.isActive !== false && r.isActive !== 'false';
  });

  var today = todayIso_();
  var now = new Date();
  var monthStart = firstOfMonthIso_(now);

  var rangeFrom = params.dateFrom || monthStart;
  var rangeTo = params.dateTo || today;

  var todayIncome = sumIncomeInRange_(bookings, today, today);
  var todayExpenses = sumExpensesInRange_(expenses, today, today);

  var monthIncome = sumIncomeInRange_(bookings, monthStart, today);
  var monthExpenses = sumExpensesInRange_(expenses, monthStart, today);

  var rangeIncome = sumIncomeInRange_(bookings, rangeFrom, rangeTo);
  var rangeExpenses = sumExpensesInRange_(expenses, rangeFrom, rangeTo);

  var rangeBookings = bookings.filter(function (b) {
    return b.checkInDate && b.checkInDate >= rangeFrom && b.checkInDate <= rangeTo;
  });
  var totalBookings = rangeBookings.length;
  var completedBookings = rangeBookings.filter(function (b) { return b.status === 'Completed'; }).length;
  var cancelledBookings = rangeBookings.filter(function (b) { return b.status === 'Cancelled'; }).length;
  var occupancyPercent = computeOccupancy_(bookings, activeRooms.length, rangeFrom, rangeTo);
  // Pending Balance: unpaid amounts on range bookings that aren't Cancelled
  // (a cancelled booking's balance was never actually owed).
  var pendingBalance = rangeBookings
    .filter(function (b) { return b.status !== 'Cancelled' && Number(b.balance) > 0; })
    .reduce(function (sum, b) { return sum + Number(b.balance); }, 0);

  return successResponse_({
    today: { income: todayIncome, expenses: todayExpenses, profit: todayIncome - todayExpenses },
    currentMonth: { income: monthIncome, expenses: monthExpenses, profit: monthIncome - monthExpenses },
    range: {
      dateFrom: rangeFrom,
      dateTo: rangeTo,
      income: rangeIncome,
      expenses: rangeExpenses,
      profit: rangeIncome - rangeExpenses,
      totalBookings: totalBookings,
      completedBookings: completedBookings,
      cancelledBookings: cancelledBookings,
      occupancyPercent: occupancyPercent,
      pendingBalance: pendingBalance
    },
    charts: {
      incomeVsExpense: [
        { label: 'Income', value: rangeIncome },
        { label: 'Expenses', value: rangeExpenses }
      ],
      monthlyRevenue: buildMonthlyRevenueTrend_(bookings, 6)
    }
  });
}
