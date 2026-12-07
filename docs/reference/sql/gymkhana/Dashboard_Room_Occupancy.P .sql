-- =============================================
-- Author:		<Author,,Name>
-- Create date: <Create Date,,>
-- Description:	<Description,,>
-- =============================================
CREATE PROCEDURE [dbo].[Dashboard_Room_Occupancy] 
	AS
BEGIN
	SELECT COUNT(Room) AS Count, DAY(CDate) AS Day
FROM            [Hotel].[dbo].[RoomClos]
WHERE        (Rent > 0) AND (CDate BETWEEN DATEADD(DAY, -7, GETDATE()) AND GETDATE())
GROUP BY CDate

END
