CREATE VIEW dbo.dfbsumtotals
AS
SELECT     SUM(Total) AS total, SUM(Service) AS service, SUM(Discount) AS discount, SUM(GTotal) AS Gtotal, SUM(Advance) AS advance, SUM(Net) AS net
FROM         dbo.BillMain
WHERE     (CDate) = '11/sep/2005'
UNION ALL
SELECT     SUM(Total) AS total, SUM(Service) AS service, SUM(Discount) AS discount, SUM(GTotal) AS Gtotal, SUM(Advance) AS advance, SUM(Net) AS net
FROM         dbo.BillMain
WHERE     (MONTH(CDate) = '9') AND cdate <> '12/sep/2005'
UNION ALL
SELECT     SUM(Total) / 11 AS total, SUM(Service) / 11 AS service, SUM(Discount) / 11 AS discount, SUM(GTotal) / 11 AS Gtotal, SUM(Advance) / 11 AS advance, 
                      SUM(Net) / 11 AS net
FROM         dbo.BillMain
WHERE     (MONTH(CDate) = '9') AND cdate <> '12/sep/2005'
