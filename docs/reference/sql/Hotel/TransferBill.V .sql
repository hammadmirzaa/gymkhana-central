CREATE VIEW dbo.TransferBill
AS
SELECT        1 AS cmonth, 2020 AS cyear, CustomerId, SUM(GTotal) + SUM(Service) AS t
FROM            dbo.BillMain
WHERE        (MONTH(CDate) = 1) AND (YEAR(CDate) = 2020) AND (RType <> 'Cash') AND (LEN(CustomerId) = 12)
GROUP BY CustomerId
