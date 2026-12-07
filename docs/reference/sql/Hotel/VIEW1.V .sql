CREATE VIEW dbo.VIEW1
AS
SELECT     TOP 100 PERCENT RBillid AS BillNo, Room, Name AS Guest, Balance, cdate
FROM         dbo.CheckoutMain
WHERE     (Room = '103' OR
                      Room = '104' OR
                      Room = '107' OR
                      Room = '112') AND (Balance > 0)
ORDER BY cdate DESC
