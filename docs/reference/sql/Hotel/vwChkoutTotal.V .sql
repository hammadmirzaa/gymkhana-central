CREATE VIEW dbo.vwChkoutTotal
AS
SELECT     dbo.vwRoomChkout.Name, dbo.vwRoomChkout.NoOfPersons, dbo.vwRoomChkout.Room AS roomNo, dbo.vwRoomChkout.SR AS AC, 
                      ISNULL(dbo.vwRoomClos.Rent, 0) + ISNULL(dbo.vwRoomClos.Meal, 0) + ISNULL(dbo.vwRoomClos.Phone, 0) + ISNULL(dbo.vwRoomClos.Landry, 0) 
                      + ISNULL(dbo.vwRoomClos.Mini, 0) + ISNULL(dbo.vwRoomClos.Sundry, 0) + ISNULL(dbo.vwRoomClos.Extra, 0) AS TTotal, 
                      ISNULL(dbo.vwCheckoutRec.Advance, 0) - ISNULL(dbo.vwCheckoutTotal.Advance, 0) AS Tadvance, ISNULL(dbo.vwCheckoutTotal.Total, 0) AS Ptotal, 
                      ISNULL(dbo.vwCheckoutTotal.Advance, 0) AS PAdvance, ISNULL(dbo.vwCheckoutRec.Discount, 0) AS discount, ISNULL(dbo.vwCheckoutRec.Balance, 0) 
                      AS PLAc, dbo.vwCheckoutRec.Remarks, ISNULL(dbo.vwCheckoutRec.SaleTax, 0) AS SaleTax, ISNULL(dbo.vwRoomClos.BedTax, 0) AS BedTax
FROM         dbo.vwCheckoutTotal RIGHT OUTER JOIN
                      dbo.vwRoomChkout ON dbo.vwCheckoutTotal.SR = dbo.vwRoomChkout.SR LEFT OUTER JOIN
                      dbo.vwCheckoutRec ON dbo.vwRoomChkout.SR = dbo.vwCheckoutRec.SR LEFT OUTER JOIN
                      dbo.vwRoomClos ON dbo.vwRoomChkout.SR = dbo.vwRoomClos.sr
