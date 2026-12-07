CREATE VIEW dbo.vwFandBCrview
AS
SELECT     CrNo, CDate, ResId, BillId, Amount, CType, Remarks, Discount
FROM         dbo.FBCR
