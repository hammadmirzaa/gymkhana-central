CREATE VIEW dbo.vwOverNightTotal
AS
SELECT     dbo.vwRoomOverNight.Name, dbo.vwRoomOverNight.NoOfPersons, dbo.vwRoomOverNight.Room AS roomNo, dbo.vwRoomOverNight.SR AS AC, 
                      ISNULL(dbo.vwRoomOPen.Rent, 0) + ISNULL(dbo.vwRoomOPen.Meal, 0) + ISNULL(dbo.vwRoomOPen.Phone, 0) + ISNULL(dbo.vwRoomOPen.Landry, 0) 
                      + ISNULL(dbo.vwRoomOPen.Mini, 0) + ISNULL(dbo.vwRoomOPen.Sundry, 0) + ISNULL(dbo.vwRoomOPen.Extra, 0) 
                      + ISNULL(dbo.vwRoomOPen.BedTax, 0) + ISNULL(dbo.vwRoomOPen.Cafe, 0) + ISNULL(dbo.vwRoomOPen.marala, 0) + ISNULL(dbo.vwRoomOPen.pool, 
                      0) + ISNULL(dbo.vwRoomOPen.hall, 0) AS TTotal, ISNULL(dbo.vwRoomOPen.advance, 0) AS TAdvance, ISNULL(dbo.vwCheckinTotal.Total, 0) AS Ptotal, 
                      ISNULL(dbo.vwCheckinTotal.Advance, 0) AS PAdvance, 0 AS SaleTax, ISNULL(dbo.vwRoomOPen.BedTax, 0) AS BedTax
FROM         dbo.vwRoomOverNight LEFT OUTER JOIN
                      dbo.vwRoomOPen ON dbo.vwRoomOverNight.SR = dbo.vwRoomOPen.sr LEFT OUTER JOIN
                      dbo.vwCheckinTotal ON dbo.vwRoomOverNight.SR = dbo.vwCheckinTotal.SR
