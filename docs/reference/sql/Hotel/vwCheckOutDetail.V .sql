CREATE VIEW dbo.vwCheckOut
AS
SELECT        RBillid, SUM(Rent) AS Rent, SUM(Forte) AS Food, SUM(laundry) AS laundry, SUM(mini) AS mini, SUM(sundry) AS sundry, SUM(Extra) AS Extra, SUM(Hall) AS Hall
FROM            dbo.Checkoutdetail
GROUP BY RBillid
