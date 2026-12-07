CREATE VIEW dbo.vwEventBooking
AS
SELECT     dbo.EventMenuMain.EventNo, dbo.EventMenuMain.BDate, dbo.EventMenuMain.Host, dbo.EventMenuMain.FDate, dbo.EventMenuMain.GtyPax, 
                      dbo.EventMenuMain.Rate, ISNULL(dbo.EventBill.GtyPax, 0) AS FPax, ISNULL(dbo.EventBill.Rate, 0) AS FRate, 
                      ISNULL(dbo.EventBill.SoftDrink + dbo.EventBill.Juices + dbo.EventBill.Flower + dbo.EventBill.Music + dbo.EventBill.StagDecor + dbo.EventBill.FerryLight
                       + dbo.EventBill.Tent + dbo.EventBill.Carpet + dbo.EventBill.Audio + dbo.EventBill.Transport + dbo.EventBill.Rental + dbo.EventBill.CRoom, 0) 
                      AS Other, ISNULL(dbo.EventBill.Discount, 0) AS Discount, dbo.EventMenuMain.Type
FROM         dbo.EventMenuMain LEFT OUTER JOIN
                      dbo.EventBill ON dbo.EventMenuMain.EventNo = dbo.EventBill.EventNo
