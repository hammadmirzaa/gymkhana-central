CREATE VIEW dbo.dfbsum
AS
SELECT     BillID AS BillNo, Total AS Amount, Service, Discount, GTotal, Advance AS Cash, Net AS Credit, Remarks, Monthof, TableNo
FROM         dbo.BillMain
WHERE     (CDate = '11/sep/2005')
GROUP BY BillID, Total, Service, Discount, GTotal, Advance, Net, Remarks, Monthof, TableNo
