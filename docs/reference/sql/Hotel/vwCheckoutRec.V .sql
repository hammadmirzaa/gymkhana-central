CREATE VIEW dbo.vwCheckoutRec
AS
SELECT     SR, Advance, Discount, GTotal - Advance AS Balance, Remarks, SaleTax
FROM         dbo.CheckoutMain
