/// <reference path="../pb_data/types.d.ts" />

/** Confidential bookings: only incomes and expenses (fines and contributions stay visible). */
onRecordCreate((e) => {
  const { checkPrivate } = require(`${__hooks}/lib/messages.js`);
  const error = checkPrivate(e.record.getBool("private"), e.record.getString("category"));
  if (error) throw new BadRequestError(error);
  e.next();
}, "transactions");

onRecordUpdate((e) => {
  const { checkPrivate } = require(`${__hooks}/lib/messages.js`);
  const error = checkPrivate(e.record.getBool("private"), e.record.getString("category"));
  if (error) throw new BadRequestError(error);
  e.next();
}, "transactions");
