CREATE VIEW dbo.vwcheckoutmain
AS
SELECT        dbo.CheckoutMain.RBillid, dbo.CheckoutMain.Room, dbo.CheckoutMain.Total, dbo.CheckoutMain.Discount, dbo.CheckoutMain.Total - dbo.CheckoutMain.Discount + dbo.CheckoutMain.SaleTax AS GTotal, 
                         dbo.CheckoutMain.Total - dbo.CheckoutMain.Discount - dbo.CheckoutMain.Advance AS bal, dbo.CheckoutMain.RType, dbo.CheckoutMain.cdate, dbo.CheckoutMain.SaleTax, dbo.CheckInOut.MemberID, 
                         dbo.CheckoutMain.GTotal AS Expr1, dbo.CheckoutMain.Advance, dbo.CheckoutMain.Balance, dbo.CheckoutMain.Type, dbo.CheckoutMain.Name, dbo.CheckoutMain.NoPer, dbo.vwCheckOutDetail.Rent, 
                         dbo.vwCheckOutDetail.Food, dbo.vwCheckOutDetail.laundry, dbo.vwCheckOutDetail.mini, dbo.vwCheckOutDetail.sundry, dbo.vwCheckOutDetail.Extra, dbo.vwCheckOutDetail.Hall, dbo.CheckoutMain.BedTax, 
                         dbo.CheckInOut.ArrivalDt
FROM            dbo.CheckoutMain INNER JOIN
                         dbo.CheckInOut ON dbo.CheckoutMain.SR = dbo.CheckInOut.SR INNER JOIN
                         dbo.vwCheckOutDetail ON dbo.CheckoutMain.RBillid = dbo.vwCheckOutDetail.RBillid
