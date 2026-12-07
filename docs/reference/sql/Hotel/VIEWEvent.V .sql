CREATE VIEW dbo.VIEWEvent
AS
SELECT     dbo.EventMenuMain.BDate, dbo.EventMenuMain.EventNo, dbo.EventMenuMain.Host, dbo.EventMenuMain.GtyPax, dbo.EventMenuMain.Rate, 
                      dbo.EventMenuMain.FDate, dbo.EventBill.GtyPax AS FPax, dbo.EventBill.Rate AS FRate, 
                      dbo.EventBill.SoftDrink + dbo.EventBill.Juices + dbo.EventBill.Flower + dbo.EventBill.Music + dbo.EventBill.StagDecor + dbo.EventBill.FerryLight + dbo.EventBill.Tent
                       + dbo.EventBill.Carpet + dbo.EventBill.Audio + dbo.EventBill.Transport + dbo.EventBill.Rental + dbo.EventBill.CRoom AS Other, 
                      dbo.EventBill.Discount
FROM         dbo.EventMenuMain LEFT OUTER JOIN
                      dbo.EventBill ON dbo.EventMenuMain.EventNo = dbo.EventBill.EventNo
