
export interface PricingInput {
  productCost: number;
  shippingCost: number;
  paymentFeeRate: number;
  paymentFixedFee: number;
  minimumProfitMargin: number;
}

export interface PricingResult {
  minimumSellingPrice: number;
  estimatedProfit: number;
  estimatedProfitMargin: number;
  totalCostsBeforePaymentFees: number;
}

export function calculateMinimumPrice(
  input: PricingInput
): PricingResult {
  const {
    productCost,
    shippingCost,
    paymentFeeRate,
    paymentFixedFee,
    minimumProfitMargin,
  } = input;

  const values = [
    productCost,
    shippingCost,
    paymentFeeRate,
    paymentFixedFee,
    minimumProfitMargin,
  ];

  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error("Pricing values must be valid non-negative numbers.");
  }

  if (paymentFeeRate >= 1 || minimumProfitMargin >= 1) {
    throw new Error("Fee rate and profit margin must be below 100%.");
  }

  if (paymentFeeRate + minimumProfitMargin >= 1) {
    throw new Error("Combined fee rate and margin must be below 100%.");
  }

  const totalCostsBeforePaymentFees = productCost + shippingCost;

  const rawPrice =
    (totalCostsBeforePaymentFees + paymentFixedFee) /
    (1 - paymentFeeRate - minimumProfitMargin);

  const minimumSellingPrice = Math.ceil(rawPrice * 100) / 100;

  const estimatedPaymentFee =
    minimumSellingPrice * paymentFeeRate + paymentFixedFee;

  const estimatedProfit =
    minimumSellingPrice -
    totalCostsBeforePaymentFees -
    estimatedPaymentFee;

  const estimatedProfitMargin =
    estimatedProfit / minimumSellingPrice;

  return {
    minimumSellingPrice,
    estimatedProfit: Number(estimatedProfit.toFixed(2)),
    estimatedProfitMargin: Number(
      (estimatedProfitMargin * 100).toFixed(2)
    ),
    totalCostsBeforePaymentFees,
  };
}
