CREATE VIEW dbo.vwRoomBill
AS
SELECT        dbo.CheckoutMain.cdate, dbo.CheckInOut.MemberID, dbo.CheckoutMain.GTotal - dbo.vwCheckOutDetail.Food AS Amount
FROM            dbo.vwCheckOutDetail INNER JOIN
                         dbo.CheckoutMain ON dbo.vwCheckOutDetail.RBillid = dbo.CheckoutMain.RBillid INNER JOIN
                         dbo.CheckInOut ON dbo.CheckoutMain.SR = dbo.CheckInOut.SR
WHERE        (MONTH(dbo.CheckoutMain.cdate) = 3)
